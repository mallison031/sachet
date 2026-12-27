import { createHash, randomUUID } from 'node:crypto'
import {
  buildStatement,
  checkVoucherAmount,
  paymentPrice,
  isTermsSignatureValid,
  minimumDeposit,
  isVoucherSignatureValid,
  UNIT_DEFINITION,
  countCharacters,
  type Chunk,
  type PieceLine,
  type Statement,
  type StatementSession,
} from '@sachet/core'
import { getLatestCommitment } from '@stellar/mpp/channel/server'
import type { Store } from 'mppx/server'
import type { Chain, ChannelInfo } from './channel.js'
import type { Config } from './config.js'
import { ApiError } from './errors.js'
import { Generation } from './generation.js'
import { createPaywall, readVoucherAmount, type Paywall } from './paywall.js'
import type { GatewayStore, SessionRecord } from './store.js'
import { ModelBusyError, type Message, type Upstream } from './upstream.js'

/** Answers a buyer may start in a row without paying for any of them. */
const MAX_UNPAID_STARTS = 5
/** Bills kept in memory. Older ones are written again when someone asks. */
const MAX_KEPT_BILLS = 100

/** What a buyer sends to register a funded channel. */
export interface Registration {
  channelId: string
  openedTx: string
  /** Signature over a zero voucher. Proves the sender holds the commitment key. */
  zeroSignatureHex: string
  /** Signature over the price list. Goes on the bill, as proof of what the buyer agreed to. */
  termsSignatureHex: string
}

/** Everything the session service needs from outside. */
export interface Dependencies {
  config: Config
  store: GatewayStore
  chain: Chain
  upstream: Upstream
  recipient: string
  /** Signs what we say about a piece, with the account that gets paid. Buyers keep it as proof. */
  signPiece: (channelId: string, unitDefinition: string, line: PieceLine) => string
  log: (message: string) => void
}

/** Result of closing a session. An unused session has no statement. */
export interface CloseResult {
  closedTx: string | null
  statement: Statement | null
}

/** A paid chunk, as sent to the buyer. */
export interface SoldChunk {
  done: false
  seq: number
  units: number
  text: string
  paidBase: string
  sellerSignatureHex: string
}

/** In-memory state of an open session. Losing it in a restart loses no money. */
interface Live {
  paywall: Paywall
  generation: Generation | null
  /** A chunk that is priced and waiting for its voucher. */
  offer: { chunk: Chunk; text: string } | null
  /** The last paid chunk of this answer, in case the connection dropped before it arrived. */
  sold: SoldChunk | null
  /** The model finished this answer, so asking for more is not a mistake. */
  isFinished: boolean
  /** Model usage set aside for this answer. Null once it is settled. */
  reserved: { day: string; units: number } | null
  idleTimer: NodeJS.Timeout | undefined
  unpaidStarts: number
}

/** Runs sessions from registration to close. */
export class SessionService {
  readonly #deps: Dependencies
  readonly #sdkStore: Store.AtomicStore
  readonly #live = new Map<string, Live>()
  readonly #locks = new Map<string, Promise<unknown>>()
  /** Bills of closed sessions, which never change. Signing every line of a long one takes a while. */
  readonly #bills = new Map<string, Statement>()

  constructor(deps: Dependencies) {
    this.#deps = deps
    this.#sdkStore = deps.store.sdkStore()
  }

  /** Accepts a funded channel. Registering it again returns the same session. */
  async register(registration: Registration): Promise<StatementSession> {
    const { config, store, chain } = this.#deps
    const { channelId, openedTx, zeroSignatureHex, termsSignatureHex } = registration
    const info = await chain.readChannel(channelId)
    if (!info) throw new ApiError(422, 'not_a_channel', 'This is not a supported channel contract.')
    const proof = { cumulativeBase: 0n, signatureHex: zeroSignatureHex }
    if (!isVoucherSignatureValid(channelId, info.commitmentPubkey, proof)) {
      throw new ApiError(403, 'bad_proof', 'The signature does not match the channel.')
    }
    const existing = store.getSessionByChannel(channelId)
    if (existing) return existing.session

    this.#checkTerms(info)
    // Closing each session costs the gateway a fee, even if nothing was bought.
    if (store.unfinishedSessions().length >= config.MAX_OPEN_SESSIONS) {
      throw new ApiError(503, 'too_many_sessions', 'Too many people are using this chat. Try again later.')
    }
    if (!(await chain.isDeployment(openedTx, channelId))) {
      throw new ApiError(422, 'wrong_open_transaction', 'openedTx did not open this channel.')
    }
    const session: StatementSession = {
      id: randomUUID(),
      channelId,
      funder: info.funder,
      recipient: info.recipient,
      commitmentPubkey: info.commitmentPubkey,
      asset: info.asset,
      depositBase: info.depositedBase,
      priceList: {
        model: config.UPSTREAM_MODEL,
        pricePer1kUnitsBase: config.PRICE_PER_1K_UNITS_BASE,
        openingFeeBase: config.OPENING_FEE_BASE,
        unitDefinition: UNIT_DEFINITION,
      },
      chunkUnits: config.CHUNK_UNITS,
      openedTx,
      termsSignatureHex,
      createdAt: new Date().toISOString(),
    }
    if (!isTermsSignatureValid(session, info.commitmentPubkey, termsSignatureHex)) {
      throw new ApiError(409, 'terms_changed', 'The prices changed while you were opening. Reload to see the new ones, then finish opening or take your deposit back.')
    }
    // Another request may have registered the channel while this one read the chain.
    const raced = store.getSessionByChannel(channelId)
    if (raced) return raced.session
    store.addSession(session, zeroSignatureHex)
    return session
  }

  /** Starts an answer. Replaces one that is still running. */
  chat(id: string, messages: Message[]): Promise<void> {
    return this.#withLock(id, async () => {
      const { config, store, upstream } = this.#deps
      // Counting characters at a price agreed for something else would overcharge.
      if (this.#requireOpen(id).session.priceList.unitDefinition !== UNIT_DEFINITION) {
        throw new ApiError(409, 'old_unit', 'Sachet now charges by the character, and this session agreed to something else. You were not charged. Close it to get your change, then open a new one.')
      }
      const characters = messages.reduce((sum, { content }) => sum + content.length, 0)
      if (characters > config.MAX_PROMPT_CHARS) {
        throw new ApiError(413, 'prompt_too_long', `This conversation is too long. The limit is ${config.MAX_PROMPT_CHARS} characters.`)
      }
      const live = this.#getLive(id)
      if (live.unpaidStarts >= MAX_UNPAID_STARTS) {
        throw new ApiError(429, 'too_many_unpaid', 'Pay for a piece before starting another answer.')
      }
      // Counts each prompt character as a unit, which overstates the real usage.
      const mostUnits = characters + config.MAX_UNITS_PER_REQUEST
      const day = new Date().toISOString().slice(0, 10)
      if (config.HOSTED_UNIT_CAP && !store.reserveHostedUnits(day, mostUnits, config.HOSTED_UNIT_CAP)) {
        throw new ApiError(503, 'model_budget_spent', 'This chat has used up its AI budget for today. You were not charged for this question. Close the session to get your change, and try again tomorrow.')
      }
      this.#stopAnswer(live)
      live.reserved = config.HOSTED_UNIT_CAP ? { day, units: mostUnits } : null
      live.sold = null
      live.isFinished = false
      live.unpaidStarts++
      live.generation = new Generation(upstream, messages, config.UPSTREAM_TIMEOUT_MS)
      this.#restartIdleTimer(live)
    })
  }

  /** Prices the next chunk, or releases it when the request carries an exact voucher. */
  chunk(id: string, request: Request): Promise<Response> {
    return this.#withLock(id, async () => {
      const record = this.#requireOpen(id)
      const live = this.#getLive(id)
      if (live.isFinished) return Response.json({ done: true })
      if (!live.generation) throw new ApiError(409, 'no_answer', 'Send a message first.')
      // The timer measures how long the buyer waits, not how long the model takes.
      clearTimeout(live.idleTimer)
      try {
        return await this.#sellChunk(record, live, live.generation, request)
      } finally {
        if (live.generation) this.#restartIdleTimer(live)
      }
    })
  }

  async #sellChunk(
    record: SessionRecord,
    live: Live,
    generation: Generation,
    request: Request,
  ): Promise<Response> {
    const offer = live.offer ?? (await this.#prepareOffer(record, live, generation))
    if (!offer) return Response.json({ done: true })
    const { chunk, text } = offer

    if (request.headers.has('authorization')) {
      const paid = readVoucherAmount(request)
      const previous = chunk.cumulativeBase - chunk.priceBase
      if (paid === null || !checkVoucherAmount(paid, previous, chunk.priceBase).ok) {
        throw new ApiError(400, 'wrong_voucher', `Expected a total of ${chunk.cumulativeBase}.`)
      }
    }
    const result = await live.paywall(request, chunk.priceBase)
    if (result.status === 402) return result.challenge

    await this.#recordPayment(record.session)
    live.offer = null
    live.unpaidStarts = 0
    live.sold = {
      done: false,
      seq: chunk.seq,
      units: chunk.units,
      text,
      paidBase: `${chunk.cumulativeBase}`,
      sellerSignatureHex: this.#sign(record.session, chunk),
    }
    return result.withReceipt(Response.json(live.sold))
  }

  /** Sends the last paid chunk again, free. Waits for a payment that is still being processed. */
  resend(id: string): Promise<SoldChunk> {
    return this.#withLock(id, async () => {
      this.#requireSession(id)
      const sold = this.#live.get(id)?.sold
      if (!sold) throw new ApiError(404, 'nothing_to_resend', 'There is no paid piece to send again.')
      return sold
    })
  }

  /** Closes the channel with the highest voucher. Safe to call again after a failure. */
  close(id: string): Promise<CloseResult> {
    // Do not wait for a slow model.
    this.#live.get(id)?.generation?.stop()
    return this.#withLock(id, () => this.#closeLocked(id))
  }

  /** Does the work of a close. Call it only while holding the session's lock. */
  async #closeLocked(id: string): Promise<CloseResult> {
    const { store, chain, log } = this.#deps
    const record = this.#requireSession(id)
    if (record.status !== 'closed') {
      const live = this.#live.get(id)
      if (live) this.#stopAnswer(live)
      this.#live.delete(id)
      store.markClosing(id)
      await this.#recordPayment(record.session)
      const highest = store.latestVoucher(id)
      const closedTx = await chain
        .closeChannel({
          channelId: record.session.channelId,
          amountBase: highest?.cumulativeBase ?? 0n,
          signatureHex: highest?.signatureHex ?? record.zeroSignatureHex,
          store: this.#sdkStore,
        })
        .catch((error: unknown) => {
          log(`Close failed in session ${id}: ${describe(error)}`)
          throw new ApiError(502, 'close_pending', 'The close did not finish. It will be retried.')
        })
      store.markClosed(id, closedTx, new Date().toISOString())
    }
    const { closedTx } = this.#requireSession(id)
    return { closedTx, statement: this.#buildStatement(id) }
  }

  /** Returns the bill of a closed session. */
  statement(id: string): Statement {
    const { status } = this.#requireSession(id)
    if (status !== 'closed') throw new ApiError(409, 'not_closed', 'Close the session first.')
    const statement = this.#buildStatement(id)
    if (!statement) throw new ApiError(404, 'no_statement', 'Nothing was paid, or the closing transaction is unknown.')
    return statement
  }

  /**
   * Closes every session whose funder started a close, before the funder can
   * take back earned money. Also retries closes that failed or were interrupted.
   */
  async settleStartedCloses(): Promise<void> {
    const { store, chain, log } = this.#deps
    const sessions = store.unfinishedSessions()
    const open = sessions.filter(({ status }) => status === 'open').map(({ session }) => session)
    const started = new Set(await chain.findStartedCloses(open.map(({ channelId }) => channelId)))
    const due = sessions.filter(
      ({ status, session }) => status === 'closing' || started.has(session.channelId),
    )
    for (const { session } of due) {
      try {
        await this.close(session.id)
        log(`Closed session ${session.id}`)
      } catch (error) {
        log(`Could not close session ${session.id}: ${describe(error)}`)
      }
    }
  }

  /**
   * Closes sessions that have had no payment for a while, so the gateway collects
   * what it earned and the buyer's change goes back. Never cuts off an answer.
   */
  async closeIdleSessions(): Promise<void> {
    const { store, log } = this.#deps
    const idle = store.unfinishedSessions().filter((record) => this.#isIdle(record))
    for (const { session } of idle) {
      try {
        const closed = await this.#withLock(session.id, async () => {
          // The buyer may have come back while this waited for the lock.
          if (this.#live.get(session.id)?.generation || !this.#isIdle(this.#requireSession(session.id))) return false
          await this.#closeLocked(session.id)
          return true
        })
        if (closed) log(`Closed idle session ${session.id}`)
      } catch (error) {
        log(`Could not close idle session ${session.id}: ${describe(error)}`)
      }
    }
  }

  /** Stops all running answers. */
  stop(): void {
    for (const live of this.#live.values()) this.#stopAnswer(live)
  }

  #isIdle({ session, status }: SessionRecord): boolean {
    const { config, store } = this.#deps
    const lastActive = store.latestVoucher(session.id)?.receivedAt ?? session.createdAt
    return status === 'open' && Date.now() - Date.parse(lastActive) >= config.IDLE_CLOSE_MS
  }

  #checkTerms(info: ChannelInfo): void {
    const { config, recipient } = this.#deps
    const refuse = (code: string, message: string) => new ApiError(422, code, message)
    if (info.recipient !== recipient) throw refuse('wrong_recipient', `The recipient must be ${recipient}.`)
    if (info.asset !== config.CHANNEL_ASSET) throw refuse('wrong_asset', `The token must be ${config.CHANNEL_ASSET}.`)
    if (info.closeStarted || info.withdrawnBase > 0n) throw refuse('channel_used', 'Open a new channel.')
    if (info.depositedBase <= 0n) throw refuse('no_deposit', 'The channel is empty.')
    const minimumBase = minimumDeposit(config.CHUNK_UNITS, {
      pricePer1kUnitsBase: config.PRICE_PER_1K_UNITS_BASE,
      openingFeeBase: config.OPENING_FEE_BASE,
    })
    if (info.depositedBase < minimumBase) throw refuse('deposit_too_small', `The smallest deposit is ${minimumBase}.`)
    if (info.depositedBase > config.MAX_DEPOSIT_BASE) {
      throw refuse('deposit_too_large', `The largest deposit is ${config.MAX_DEPOSIT_BASE}.`)
    }
    if (info.refundWaitLedgers < config.MIN_REFUND_WAIT_LEDGERS) {
      throw refuse('refund_wait_too_short', `The refund wait must be at least ${config.MIN_REFUND_WAIT_LEDGERS} ledgers.`)
    }
  }

  async #prepareOffer(
    { session }: SessionRecord,
    live: Live,
    generation: Generation,
  ): Promise<Live['offer']> {
    const { config, store, log } = this.#deps
    let text: string
    try {
      text = await generation.read(session.chunkUnits)
    } catch (error) {
      // A stopped or failed answer keeps its whole reservation, because the model may have worked on it.
      if (error instanceof ModelBusyError) this.#settleUsage(live, 0)
      this.#stopAnswer(live)
      log(`Model failed in session ${session.id}: ${describe(error)}`)
      if (error instanceof ModelBusyError) {
        throw new ApiError(503, 'model_busy', `The AI has reached its limit. You were not charged. Try again ${formatWait(error.retryAfterSeconds)}.`)
      }
      throw new ApiError(502, 'model_failed', 'The model stopped answering. You were not charged.')
    }
    if (generation.usedUnits !== undefined) this.#settleUsage(live, generation.usedUnits)
    if (text === '') {
      this.#stopAnswer(live)
      live.isFinished = true
      return null
    }
    // Finish any payment a crash interrupted, before its chunk record is replaced.
    await this.#recordPayment(session)
    const units = countCharacters(text)
    const previous = store.latestVoucher(session.id)
    const priceBase = paymentPrice(!previous, units, session.priceList)
    const cumulativeBase = (previous?.cumulativeBase ?? 0n) + priceBase
    if (cumulativeBase > session.depositBase || cumulativeBase > config.MAX_SESSION_SPEND_BASE) {
      this.#stopAnswer(live)
      throw new ApiError(403, 'spend_limit', 'The next piece would cost more than this session can spend. Close it to get your change.')
    }
    const chunk: Chunk = {
      seq: (previous?.seq ?? 0) + 1,
      units,
      textSha256: createHash('sha256').update(text).digest('hex'),
      priceBase,
      cumulativeBase,
    }
    store.savePricedChunk(session.id, chunk)
    live.offer = { chunk, text }
    return live.offer
  }

  /**
   * Copies the SDK's latest accepted voucher into our records before its text
   * is released. Called again later, it repairs a crash between the two writes.
   */
  async #recordPayment(session: StatementSession): Promise<void> {
    const { store } = this.#deps
    const latest = await getLatestCommitment({ store: this.#sdkStore, channel: session.channelId })
    if (!latest || latest.amount === (store.latestVoucher(session.id)?.cumulativeBase ?? 0n)) return
    const chunk = store.unpaidChunk(session.id)
    if (chunk?.cumulativeBase !== latest.amount) {
      throw new Error(`Session ${session.id} has a voucher that matches no chunk`)
    }
    store.saveVoucher(session.id, {
      seq: chunk.seq,
      cumulativeBase: latest.amount,
      signatureHex: Buffer.from(latest.signature).toString('hex'),
      receivedAt: new Date().toISOString(),
    })
  }

  #buildStatement(id: string): Statement | null {
    const kept = this.#bills.get(id)
    if (kept) return kept
    const { store } = this.#deps
    const { session, closedTx, closedAt } = this.#requireSession(id)
    const vouchers = store.vouchers(id)
    if (vouchers.length === 0 || !closedTx || !closedAt) return null
    // Signing a line again gives the signature the buyer already has, so it does not need to be stored.
    const chunks = store.paidChunks(id).map((chunk) => ({ ...chunk, sellerSignatureHex: this.#sign(session, chunk) }))
    const statement = buildStatement({ session, chunks, vouchers, closeTxHash: closedTx, generatedAt: closedAt })
    const [oldest] = this.#bills.keys()
    if (oldest !== undefined && this.#bills.size >= MAX_KEPT_BILLS) this.#bills.delete(oldest)
    this.#bills.set(id, statement)
    return statement
  }

  #sign({ channelId, priceList }: StatementSession, line: PieceLine): string {
    return this.#deps.signPiece(channelId, priceList.unitDefinition, line)
  }

  #requireSession(id: string): SessionRecord {
    const record = this.#deps.store.getSession(id)
    if (!record) throw new ApiError(404, 'no_session', 'There is no such session.')
    return record
  }

  #requireOpen(id: string): SessionRecord {
    const record = this.#requireSession(id)
    if (record.status !== 'open') throw new ApiError(409, 'session_closed', 'This session has closed. Close it here to see your bill.')
    return record
  }

  #getLive(id: string): Live {
    const existing = this.#live.get(id)
    if (existing) return existing
    const { config } = this.#deps
    const live: Live = {
      paywall: createPaywall({
        session: this.#requireSession(id).session,
        store: this.#sdkStore,
        challengeSecret: config.MPP_SECRET_KEY,
        rpcUrl: config.STELLAR_RPC_URL,
      }),
      generation: null,
      offer: null,
      sold: null,
      isFinished: false,
      reserved: null,
      idleTimer: undefined,
      unpaidStarts: 0,
    }
    this.#live.set(id, live)
    return live
  }

  #restartIdleTimer(live: Live): void {
    clearTimeout(live.idleTimer)
    live.idleTimer = setTimeout(() => this.#stopAnswer(live), this.#deps.config.CHUNK_TIMEOUT_MS)
    live.idleTimer.unref()
  }

  /** Counts what an answer really used in place of the most it could have used. */
  #settleUsage(live: Live, used: number): void {
    if (live.reserved) this.#deps.store.correctHostedUnits(live.reserved.day, live.reserved.units, used)
    live.reserved = null
  }

  #stopAnswer(live: Live): void {
    clearTimeout(live.idleTimer)
    live.reserved = null
    live.generation?.stop()
    live.generation = null
    live.offer = null
  }

  /** Runs one task at a time per session, so two requests cannot pay for the same chunk. */
  #withLock<T>(id: string, task: () => Promise<T>): Promise<T> {
    const result = (this.#locks.get(id) ?? Promise.resolve()).then(task)
    const settled = result.then(
      () => undefined,
      () => undefined,
    )
    this.#locks.set(id, settled)
    void settled.then(() => {
      if (this.#locks.get(id) === settled) this.#locks.delete(id)
    })
    return result
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error'
}

/** Says when to try again, in minutes or hours. */
function formatWait(seconds: number | null): string {
  if (seconds === null) return 'later'
  const minutes = Math.ceil(seconds / 60)
  const [count, unit] = minutes < 60 ? [minutes, 'minute'] : [Math.ceil(minutes / 60), 'hour']
  return `in about ${count} ${unit}${count === 1 ? '' : 's'}`
}
