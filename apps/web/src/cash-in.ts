import { nativeBalance } from '@sachet/cli/testnet'
import { Networks, WebAuth, type Keypair, type Transaction } from '@stellar/stellar-sdk'
import { getTestMoney } from './free-money.js'

/** Stellar's official practice cash-in service. It is testnet only, and no setting can change it. */
const DOMAIN = 'testanchor.stellar.org'
const SERVICE = `https://${DOMAIN}`
/** The key the service publishes in its stellar.toml. */
const SERVICE_KEY = 'GCHLHDBOKG2JWMJQBTLSL5XG6NO7ESXI2TAQKZXCXWXB5WI2X6W233PR'
/** Suggested on the service's page, where the buyer can change it. It accepts 1 to 10. */
const AMOUNT_XLM = '5'
const REQUEST_TIMEOUT_MS = 15_000
const POLL_MS = 3000
const GIVE_UP_MS = 600_000
const BALANCE_ATTEMPTS = 10
const FAILED = new Set(['error', 'expired', 'refunded', 'no_market', 'too_small', 'too_large'])

/** What reached the wallet, by Stellar's own record. */
export interface Arrival {
  amountBase: bigint
  /** The service's transaction, when it named one. */
  txHash: string | null
}

/** A practice bank transfer that is waiting for the buyer. */
export interface TopUp {
  /** The service's own page, which asks for the details. */
  page: string
  /** Waits for the money. Stops when `signal` is aborted. */
  arrival: (signal: AbortSignal) => Promise<Arrival>
}

/**
 * Starts a practice bank transfer into a test wallet, using Stellar's cash-in standards:
 * SEP-10 to sign in and SEP-24 to deposit. No real money or bank is involved.
 */
export async function startTopUp(payer: Keypair, serviceKey = SERVICE_KEY): Promise<TopUp> {
  const address = payer.publicKey()
  await getTestMoney(address)
  const before = await nativeBalance(address)
  const { transaction } = await request(`/auth?account=${address}`)
  const challenge = readChallenge(transaction, address, serviceKey)
  challenge.sign(payer)
  // The token stays in memory, so it is gone when the page closes.
  const { token } = await request('/auth', undefined, { transaction: challenge.toXDR() })
  const deposit = await request('/sep24/transactions/deposit/interactive', String(token), {
    asset_code: 'native',
    account: address,
    amount: AMOUNT_XLM,
  })
  const page = String(deposit['url'])
  if (!isStellarPage(page)) throw new Error('The practice bank gave an unexpected page, so Sachet did not open it.')

  return {
    page,
    async arrival(signal) {
      const txHash = await waitUntilPaid(String(deposit['id']), String(token), signal)
      for (let attempt = 0; attempt < BALANCE_ATTEMPTS; attempt++) {
        const amountBase = (await nativeBalance(address)) - before
        if (amountBase > 0n) return { amountBase, txHash }
        await pause(signal)
      }
      throw new Error('The practice bank says it paid, but the money has not reached your test wallet yet.')
    },
  }
}

/** Checks a sign-in request before it is signed, so the service cannot get any other transaction signed. */
function readChallenge(transaction: unknown, address: string, serviceKey: string): Transaction {
  try {
    const { tx, clientAccountID } = WebAuth.readChallengeTx(String(transaction), serviceKey, Networks.TESTNET, DOMAIN, DOMAIN)
    if (clientAccountID === address) return tx
  } catch {
    // Refused below, like a request for another account.
  }
  throw new Error('Sachet could not trust the practice bank’s sign-in request. Nothing was signed.')
}

function isStellarPage(page: string): boolean {
  if (!URL.canParse(page)) return false
  const { protocol, hostname } = new URL(page)
  return protocol === 'https:' && hostname.endsWith('.stellar.org')
}

/** Follows the transfer until the service has paid. Returns its transaction hash, if it gave one. */
async function waitUntilPaid(id: string, token: string, signal: AbortSignal): Promise<string | null> {
  const end = Date.now() + GIVE_UP_MS
  while (Date.now() < end) {
    // A dropped connection says nothing about the transfer, so keep asking.
    const answer = await request(`/sep24/transaction?id=${encodeURIComponent(id)}`, token).catch(() => null)
    const { status, stellar_transaction_id: hash } = (answer?.['transaction'] ?? {}) as Record<string, unknown>
    if (status === 'completed') return typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash) ? hash : null
    if (FAILED.has(String(status))) throw new Error('The practice transfer did not go through. You can try again, or carry on without it.')
    await pause(signal)
  }
  throw new Error('Nothing arrived in 10 minutes, so Sachet stopped waiting. You can carry on without it.')
}

function pause(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(new Error('You stopped waiting for the practice transfer.'))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, POLL_MS)
    if (signal.aborted) stop()
    else signal.addEventListener('abort', stop, { once: true })
  })
}

async function request(path: string, token?: string, body?: object): Promise<Record<string, unknown>> {
  const response = await fetch(SERVICE + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error('The practice bank is not answering. Try again later, or carry on without it.')
  return (await response.json()) as Record<string, unknown>
}
