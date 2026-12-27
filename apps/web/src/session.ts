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
import {
  accountExists,
  finishDeployment,
  finishRecovery,
  nativeBalance,
  server,
  startRecovery,
  type Signer,
} from '@sachet/cli/testnet'
import { formatTokens, parseStatement, serializeStatement, type OverchargeProof, type Statement } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { Store } from 'mppx'
import { getTestMoney } from './free-money.js'
import { walletSigner, type Approve, type WalletRef } from './wallet.js'

/** Failures from inside the libraries, which say nothing useful to a buyer. */
const NO_ANSWER = /network error|status code \d|timeout|failed to fetch/i

/** The web app talks to the gateway on its own address. */
export const GATEWAY = window.location.origin

const KEY = 'sachet:session'
const PAYER_PREFIX = 'sachet:payer:'
/** Stellar keeps some XLM in every account, and the wallet also pays the network fee. */
const KEEP_IN_WALLET = 20_000_000n

/** One question or answer. Answers keep their paid pieces apart. */
export type Turn = { role: 'user'; text: string } | { role: 'assistant'; chunks: PaidChunk[] }

/** Everything about the current session. Saved in this browser so a reload loses nothing. */
export interface Saved {
  /** Key of the free test wallet, or null when the buyer connected their own. */
  funderSecret: string | null
  wallet: WalletRef | null
  commitmentSecret: string
  /** The signed deposit, from just before it is sent until its result is known. */
  pendingDeposit: string | null
  /** Set once the deposit is on chain, even if the gateway has not answered yet. */
  deposit: { channelId: string; openedTx: string } | null
  session: OpenSession | null
  turns: Turn[]
  closed: { txHash: string | null; statement: Statement | null } | null
  /** Ledger from which the deposit can be taken back without the gateway. */
  recoverFrom: number | null
  /** Kept when the seller billed too much. Nothing more is bought in this session. */
  proof: OverchargeProof | null
}

/** Reads the saved session, or null when there is none or it cannot be read. */
export function load(): Saved | null {
  const text = localStorage.getItem(KEY)
  if (!text) return null
  try {
    // Only amounts are read as numbers, because a question or an answer can also be text like "2n".
    const stored = JSON.parse(text, (key, value: unknown) =>
      key.endsWith('Base') && typeof value === 'string' && /^\d+n$/.test(value) ? BigInt(value.slice(0, -1)) : value,
    ) as Saved & { closed: { statement: string | null } | null }
    // Sessions saved by older versions lack these.
    const saved = { ...stored, wallet: stored.wallet ?? null, pendingDeposit: stored.pendingDeposit ?? null, proof: stored.proof ?? null }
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

/** Tells whether money may already be on its way, so the same session must be finished first. */
export function isUnfinished(saved: Saved | null): boolean {
  return saved?.deposit != null || saved?.pendingDeposit != null
}

/** The account that paid the deposit and gets the change. */
export function payerAddress({ wallet, funderSecret }: Saved): string {
  if (wallet) return wallet.address
  if (!funderSecret) throw new Error('This session has no wallet')
  return Keypair.fromSecret(funderSecret).publicKey()
}

/** How to name the wallet the change goes to. */
export function payerName({ wallet }: Saved): string {
  return wallet ? 'your wallet' : 'your test wallet'
}

/** A session that has not started: only the keys, and who pays. */
function blank(funderSecret: string | null, wallet: WalletRef | null): Saved {
  return {
    funderSecret,
    wallet,
    commitmentSecret: Keypair.random().secret(),
    pendingDeposit: null,
    deposit: null,
    session: null,
    turns: [],
    closed: null,
    recoverFrom: null,
    proof: null,
  }
}

/** Saves the free test wallet before any deposit, so a top-up and the deposit after it use the same one. */
export function readyTestWallet(previous: Saved | null): Saved {
  if (isUnfinished(previous)) throw new Error('Finish opening your session first. It still holds a deposit.')
  const saved = blank(previous?.funderSecret ?? Keypair.random().secret(), null)
  save(saved)
  return saved
}

/**
 * Deposits and registers. The deposit comes from `wallet`, or from a new test wallet
 * when it is null. Reports each step and saves after each one.
 */
export async function open(
  info: GatewayInfo,
  depositBase: bigint,
  onStep: (step: string) => void,
  previous: Saved | null,
  wallet: WalletRef | null,
  approve: Approve,
): Promise<Saved> {
  const saved: Saved = previous && isUnfinished(previous)
    ? { ...previous }
    : blank(wallet ? null : (previous?.funderSecret ?? Keypair.random().secret()), wallet)
  save(saved)
  const commitmentKey = Keypair.fromSecret(saved.commitmentSecret)
  if (saved.pendingDeposit && !saved.deposit) {
    onStep('Looking for your deposit on Stellar')
    const found = await finishDeployment(saved.pendingDeposit)
    saved.pendingDeposit = null
    if (found) saved.deposit = { channelId: found.channel, openedTx: found.openHash }
    save(saved)
    if (!found) {
      throw new Error('Your deposit did not go through, so no deposit was taken. You can start again.')
    }
  }
  if (saved.deposit) {
    onStep('Connecting to Sachet')
    const { channelId, openedTx } = saved.deposit
    saved.session = await registerChannel(GATEWAY, info, commitmentKey, channelId, openedTx)
  } else {
    if (saved.wallet) {
      onStep('Checking your wallet')
      await requireFunds(saved.wallet.address, depositBase)
      onStep('Preparing your deposit')
    } else {
      onStep('Getting free test money')
      await getTestMoney(payerAddress(saved))
      onStep('Locking your deposit on Stellar')
    }
    const onDeployed = (channelId: string, openedTx: string) => {
      saved.deposit = { channelId, openedTx }
      saved.pendingDeposit = null
      save(saved)
      onStep('Connecting to Sachet')
    }
    const onSigned = (transactionXdr: string) => {
      saved.pendingDeposit = transactionXdr
      save(saved)
      onStep('Locking your deposit on Stellar')
    }
    const keys = { funder: signerFor(saved, approve), commitmentKey }
    saved.session = await openSession(GATEWAY, info, keys, depositBase, onDeployed, onSigned)
  }
  save(saved)
  return { ...saved }
}

/** Thrown when a connected wallet has never been used on testnet. */
export class EmptyWallet extends Error {
  constructor() {
    super('This wallet has no test money yet.')
  }
}

async function requireFunds(address: string, depositBase: bigint): Promise<void> {
  if (!(await accountExists(address))) throw new EmptyWallet()
  const needed = depositBase + KEEP_IN_WALLET
  if ((await nativeBalance(address)) < needed) {
    throw new Error(`Your wallet needs at least ${formatTokens(needed)} test XLM for this deposit.`)
  }
}

function signerFor(saved: Saved, approve: Approve): Keypair | Signer {
  if (saved.wallet) return walletSigner(saved.wallet, approve)
  if (!saved.funderSecret) throw new Error('This session has no wallet')
  return Keypair.fromSecret(saved.funderSecret)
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
export async function beginRecovery(saved: Saved, approve: Approve): Promise<number> {
  if (!saved.deposit) throw new Error('There is no deposit')
  return startRecovery(saved.deposit.channelId, signerFor(saved, approve))
}

/** Finishes taking the deposit back. Returns null while the wait is not over. */
export async function completeRecovery(saved: Saved, approve: Approve): Promise<string | null> {
  if (!saved.deposit || saved.recoverFrom === null) throw new Error('Recovery has not started')
  if ((await server.getLatestLedger()).sequence < saved.recoverFrom) return null
  return finishRecovery(saved.deposit.channelId, signerFor(saved, approve))
}

/** Turns an error into something a person can act on. */
export function explain(error: unknown): string {
  if (error instanceof GatewayError) return error.message
  if (error instanceof TypeError) return 'Could not connect. Check your internet, wait a minute, then try again.'
  if (!(error instanceof Error) || error.name === 'ZodError' || error.name === '$ZodError') return 'Something went wrong. Try again.'
  return NO_ANSWER.test(error.message) ? 'Stellar is not answering. Wait a minute, then try again.' : error.message
}

/** Remembers the highest total signed, so a reload can never sign for less or lose count. */
const payerStore = Store.from({
  get: async (key: string) => JSON.parse(localStorage.getItem(PAYER_PREFIX + key) ?? 'null') as unknown,
  put: async (key: string, value: unknown) => localStorage.setItem(PAYER_PREFIX + key, JSON.stringify(value)),
  delete: async (key: string) => localStorage.removeItem(PAYER_PREFIX + key),
} as Store.Store)
