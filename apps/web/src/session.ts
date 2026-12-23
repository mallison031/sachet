import {
  createBuyer,
  GatewayError,
  openSession,
  registerChannel,
  type Buyer,
  type GatewayInfo,
  type Message,
  type OpenSession,
  type PaidChunk,
} from '@sachet/cli/client'
import { finishRecovery, fundIfMissing, server, startRecovery } from '@sachet/cli/testnet'
import { parseStatement, serializeStatement, type Statement } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { Store } from 'mppx'

/** The web app talks to the gateway on its own address. */
export const GATEWAY = window.location.origin

const KEY = 'sachet:session'
const PAYER_PREFIX = 'sachet:payer:'

/** One question or answer. Answers keep their paid pieces apart. */
export type Turn = { role: 'user'; text: string } | { role: 'assistant'; chunks: PaidChunk[] }

/** Everything about the current session. Saved in this browser so a reload loses nothing. */
export interface Saved {
  funderSecret: string
  commitmentSecret: string
  /** Set once the deposit is on chain, even if the gateway has not answered yet. */
  deposit: { channelId: string; openedTx: string } | null
  session: OpenSession | null
  turns: Turn[]
  closed: { txHash: string | null; statement: Statement | null } | null
  /** Ledger from which the deposit can be taken back without the gateway. */
  recoverFrom: number | null
}

/** Reads the saved session, or null when there is none or it cannot be read. */
export function load(): Saved | null {
  const text = localStorage.getItem(KEY)
  if (!text) return null
  try {
    const saved = JSON.parse(text, (_key, value: unknown) =>
      typeof value === 'string' && /^\d+n$/.test(value) ? BigInt(value.slice(0, -1)) : value,
    ) as Saved & { closed: { statement: string | null } | null }
    if (!saved.closed) return saved
    const { statement } = saved.closed
    return { ...saved, closed: { ...saved.closed, statement: statement ? parseStatement(statement) : null } }
  } catch {
    return null
  }
}

/** Saves the session. */
export function save(saved: Saved): void {
  const closed = saved.closed && {
    ...saved.closed,
    statement: saved.closed.statement && serializeStatement(saved.closed.statement),
  }
  localStorage.setItem(
    KEY,
    JSON.stringify({ ...saved, closed }, (_key, value: unknown) =>
      typeof value === 'bigint' ? `${value}n` : value,
    ),
  )
}

/** Forgets the session and its keys. */
export function forget(): void {
  for (const key of Object.keys(localStorage)) {
    if (key === KEY || key.startsWith(PAYER_PREFIX)) localStorage.removeItem(key)
  }
}

/** Creates a test wallet, deposits and registers. Reports each step and saves after each one. */
export async function open(
  info: GatewayInfo,
  depositBase: bigint,
  onStep: (step: string) => void,
  previous: Saved | null,
): Promise<Saved> {
  const saved: Saved = previous ?? {
    funderSecret: Keypair.random().secret(),
    commitmentSecret: Keypair.random().secret(),
    deposit: null,
    session: null,
    turns: [],
    closed: null,
    recoverFrom: null,
  }
  save(saved)
  const funder = Keypair.fromSecret(saved.funderSecret)
  const commitmentKey = Keypair.fromSecret(saved.commitmentSecret)
  if (saved.deposit) {
    onStep('Connecting to the gateway')
    const { channelId, openedTx } = saved.deposit
    saved.session = await registerChannel(GATEWAY, info, commitmentKey, channelId, openedTx)
  } else {
    onStep('Getting free test money')
    await fundIfMissing(funder.publicKey())
    onStep('Locking your deposit on Stellar')
    saved.session = await openSession(GATEWAY, info, { funder, commitmentKey }, depositBase, (channelId, openedTx) => {
      saved.deposit = { channelId, openedTx }
      save(saved)
      onStep('Connecting to the gateway')
    })
  }
  save(saved)
  return { ...saved }
}

/** Creates the paying side of a saved session. */
export function buyerFor(saved: Saved): Buyer {
  if (!saved.session) throw new Error('There is no open session')
  return createBuyer(GATEWAY, saved.session, Keypair.fromSecret(saved.commitmentSecret), payerStore)
}

/** Turns the conversation into messages for the model. */
export function toMessages(turns: Turn[]): Message[] {
  return turns
    .map((turn): Message =>
      turn.role === 'user'
        ? { role: 'user', content: turn.text }
        : { role: 'assistant', content: turn.chunks.map(({ text }) => text).join('') },
    )
    .filter(({ content }) => content !== '')
}

/** Starts taking the deposit back without the gateway. */
export async function beginRecovery(saved: Saved): Promise<number> {
  if (!saved.deposit) throw new Error('There is no deposit')
  return startRecovery(saved.deposit.channelId, Keypair.fromSecret(saved.funderSecret))
}

/** Finishes taking the deposit back. Returns null while the wait is not over. */
export async function completeRecovery(saved: Saved): Promise<string | null> {
  if (!saved.deposit || saved.recoverFrom === null) throw new Error('Recovery has not started')
  if ((await server.getLatestLedger()).sequence < saved.recoverFrom) return null
  return finishRecovery(saved.deposit.channelId, Keypair.fromSecret(saved.funderSecret))
}

/** Turns an error into something a person can act on. */
export function explain(error: unknown): string {
  if (error instanceof GatewayError) return error.message
  if (error instanceof TypeError) return 'Could not connect. Check your internet and that the gateway is running.'
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

/** Remembers the highest total signed, so a reload can never sign for less or lose count. */
const payerStore = Store.from({
  get: async (key: string) => JSON.parse(localStorage.getItem(PAYER_PREFIX + key) ?? 'null') as unknown,
  put: async (key: string, value: unknown) => localStorage.setItem(PAYER_PREFIX + key, JSON.stringify(value)),
  delete: async (key: string) => localStorage.removeItem(PAYER_PREFIX + key),
} as Store.Store)
