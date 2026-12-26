import type { Chunk, StatementSession, Voucher } from '@sachet/core'
import Database from 'better-sqlite3'
import { Store as MppStore } from 'mppx/server'

/** `closing` is retried until the chain confirms it. */
export type SessionStatus = 'open' | 'closing' | 'closed'

/** A stored session. */
export interface SessionRecord {
  session: StatementSession
  status: SessionStatus
  /** Signature over a zero amount, so an unused channel can still be closed. */
  zeroSignatureHex: string
  closedTx: string | null
  closedAt: string | null
}

interface SessionRow {
  details: string
  status: SessionStatus
  zero_signature: string
  closed_tx: string | null
  closed_at: string | null
}
interface ChunkRow {
  seq: number
  units: number
  text_sha256: string
  price: string
  cumulative: string
}
interface VoucherRow {
  seq: number
  cumulative: string
  signature: string
  received_at: string
}

const TABLES = `
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, channel_id TEXT NOT NULL UNIQUE, details TEXT NOT NULL,
    status TEXT NOT NULL, zero_signature TEXT NOT NULL, closed_tx TEXT, closed_at TEXT
  );
  CREATE TABLE IF NOT EXISTS chunks (
    session_id TEXT NOT NULL REFERENCES sessions(id), seq INTEGER NOT NULL, units INTEGER NOT NULL,
    text_sha256 TEXT NOT NULL, price TEXT NOT NULL, cumulative TEXT NOT NULL,
    PRIMARY KEY (session_id, seq)
  );
  CREATE TABLE IF NOT EXISTS vouchers (
    session_id TEXT NOT NULL, seq INTEGER NOT NULL, cumulative TEXT NOT NULL,
    signature TEXT NOT NULL, received_at TEXT NOT NULL,
    PRIMARY KEY (session_id, seq), FOREIGN KEY (session_id, seq) REFERENCES chunks(session_id, seq)
  );
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS hosted_days (day TEXT PRIMARY KEY, units INTEGER NOT NULL);
`

/** SQLite storage. A chunk without a voucher is one that was priced but not paid for. */
export class GatewayStore {
  readonly #db: Database.Database

  constructor(path: string) {
    this.#db = new Database(path)
    this.#db.pragma('journal_mode = WAL')
    // Vouchers are money, so wait for the disk on every commit.
    this.#db.pragma('synchronous = FULL')
    this.#db.pragma('foreign_keys = ON')
    this.#db.exec(TABLES)
  }

  close(): void {
    this.#db.close()
  }

  addSession(session: StatementSession, zeroSignatureHex: string): void {
    this.#db
      .prepare(`INSERT INTO sessions (id, channel_id, details, status, zero_signature) VALUES (?, ?, ?, 'open', ?)`)
      .run(session.id, session.channelId, writeJson(session), zeroSignatureHex)
  }

  getSession(id: string): SessionRecord | null {
    return toSession(this.#db.prepare('SELECT * FROM sessions WHERE id = ?').get(id))
  }

  getSessionByChannel(channelId: string): SessionRecord | null {
    return toSession(this.#db.prepare('SELECT * FROM sessions WHERE channel_id = ?').get(channelId))
  }

  /** Sessions that still hold money on chain. */
  unfinishedSessions(): SessionRecord[] {
    const rows = this.#db.prepare(`SELECT * FROM sessions WHERE status != 'closed'`).all()
    return rows.map(toSession).filter((record) => record !== null)
  }

  markClosing(id: string): void {
    this.#db.prepare(`UPDATE sessions SET status = 'closing' WHERE id = ? AND status = 'open'`).run(id)
  }

  markClosed(id: string, txHash: string | null, at: string): void {
    this.#db
      .prepare(`UPDATE sessions SET status = 'closed', closed_tx = ?, closed_at = ? WHERE id = ?`)
      .run(txHash, at, id)
  }

  /** Saves a priced chunk before asking for payment. Replaces an unpaid one with the same number. */
  savePricedChunk(id: string, chunk: Chunk): void {
    this.#db
      .prepare('INSERT OR REPLACE INTO chunks VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, chunk.seq, chunk.units, chunk.textSha256, `${chunk.priceBase}`, `${chunk.cumulativeBase}`)
  }

  /** Saves the voucher that pays for a priced chunk. */
  saveVoucher(id: string, voucher: Voucher): void {
    this.#db
      .prepare('INSERT INTO vouchers VALUES (?, ?, ?, ?, ?)')
      .run(id, voucher.seq, `${voucher.cumulativeBase}`, voucher.signatureHex, voucher.receivedAt)
  }

  /** The chunk that was priced but not paid for, if any. */
  unpaidChunk(id: string): Chunk | null {
    const row = this.#db
      .prepare(
        `SELECT * FROM chunks c WHERE session_id = ? AND NOT EXISTS
         (SELECT 1 FROM vouchers v WHERE v.session_id = c.session_id AND v.seq = c.seq)`,
      )
      .get(id) as ChunkRow | undefined
    return row ? toChunk(row) : null
  }

  paidChunks(id: string): Chunk[] {
    const rows = this.#db
      .prepare('SELECT c.* FROM chunks c JOIN vouchers v USING (session_id, seq) WHERE session_id = ? ORDER BY seq')
      .all(id) as ChunkRow[]
    return rows.map(toChunk)
  }

  vouchers(id: string): Voucher[] {
    const rows = this.#db
      .prepare('SELECT * FROM vouchers WHERE session_id = ? ORDER BY seq')
      .all(id) as VoucherRow[]
    return rows.map(toVoucher)
  }

  latestVoucher(id: string): Voucher | null {
    const row = this.#db
      .prepare('SELECT * FROM vouchers WHERE session_id = ? ORDER BY seq DESC LIMIT 1')
      .get(id) as VoucherRow | undefined
    return row ? toVoucher(row) : null
  }

  /** Reserves hosted model usage for a day. Returns false, reserving nothing, when it would pass the cap. */
  reserveHostedUnits(day: string, units: number, cap: number): boolean {
    this.#db.prepare('INSERT OR IGNORE INTO hosted_days VALUES (?, 0)').run(day)
    const result = this.#db
      .prepare('UPDATE hosted_days SET units = units + @units WHERE day = @day AND units + @units <= @cap')
      .run({ day, units, cap })
    return result.changes === 1
  }

  /** Replaces what was reserved for one answer with what it really used. */
  correctHostedUnits(day: string, reserved: number, used: number): void {
    this.#db.prepare('UPDATE hosted_days SET units = units + ? WHERE day = ?').run(used - reserved, day)
  }

  /** Hosted model usage counted for a day. */
  hostedUnits(day: string): number {
    return (this.#db.prepare('SELECT units FROM hosted_days WHERE day = ?').pluck().get(day) as number | undefined) ?? 0
  }

  /** Storage for the payment SDK. Updates run in one transaction, as the SDK requires. */
  sdkStore(): MppStore.AtomicStore {
    const read = this.#db.prepare('SELECT value FROM kv WHERE key = ?').pluck()
    const write = this.#db.prepare('INSERT OR REPLACE INTO kv VALUES (?, ?)')
    const remove = this.#db.prepare('DELETE FROM kv WHERE key = ?')
    const load = (key: string): unknown => {
      const text = read.get(key) as string | undefined
      return text === undefined ? null : JSON.parse(text)
    }
    const transact = <T>(work: () => T): T => this.#db.transaction(work).immediate()
    return MppStore.from({
      get: async (key) => load(key),
      put: async (key, value) => void write.run(key, JSON.stringify(value)),
      delete: async (key) => void remove.run(key),
      update: async (key, change) =>
        transact(() => {
          const next = change(load(key))
          if (next.op === 'set') write.run(key, JSON.stringify(next.value))
          if (next.op === 'delete') remove.run(key)
          return next.result
        }),
    } as MppStore.AtomicStore)
  }
}

function writeJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => (typeof item === 'bigint' ? `${item}` : item))
}

function toSession(row: unknown): SessionRecord | null {
  if (!row) return null
  const { details, status, zero_signature, closed_tx, closed_at } = row as SessionRow
  const session = JSON.parse(details) as StatementSession
  session.depositBase = BigInt(session.depositBase)
  const { priceList } = session
  priceList.pricePer1kUnitsBase = BigInt(priceList.pricePer1kUnitsBase)
  // Sessions opened before there was an opening charge do not have one.
  if (priceList.openingFeeBase !== undefined) priceList.openingFeeBase = BigInt(priceList.openingFeeBase)
  return { session, status, zeroSignatureHex: zero_signature, closedTx: closed_tx, closedAt: closed_at }
}

function toChunk(row: ChunkRow): Chunk {
  return {
    seq: row.seq,
    units: row.units,
    textSha256: row.text_sha256,
    priceBase: BigInt(row.price),
    cumulativeBase: BigInt(row.cumulative),
  }
}

function toVoucher(row: VoucherRow): Voucher {
  return {
    seq: row.seq,
    cumulativeBase: BigInt(row.cumulative),
    signatureHex: row.signature,
    receivedAt: row.received_at,
  }
}
