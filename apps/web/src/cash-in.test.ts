import { Keypair, Networks, WebAuth } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const testnet = vi.hoisted(() => ({ fundIfMissing: vi.fn(), nativeBalance: vi.fn() }))
vi.mock('@sachet/cli/testnet', () => testnet)
const { startTopUp } = await import('./cash-in.js')

const HOME = 'testanchor.stellar.org'
const PAGE = 'https://anchor-ref-ui-testanchor.stellar.org?token=t'
const HASH = 'a'.repeat(64)
const service = Keypair.random()
const payer = Keypair.random()
const never = new AbortController().signal

/** What the pretend service answers. Tests change one part at a time. */
let bank: { signer: Keypair; network: string; client: string; page: string; statuses: (string | Error)[] }
let signedIn: string[]

const reply = (body: unknown) => new Response(JSON.stringify(body))
const start = () => startTopUp(payer, service.publicKey())

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  signedIn = []
  bank = { signer: service, network: Networks.TESTNET, client: payer.publicKey(), page: PAGE, statuses: ['completed'] }
  testnet.nativeBalance.mockResolvedValueOnce(100n).mockResolvedValue(45_000_100n)
  vi.stubGlobal('fetch', async (url: string, options?: RequestInit) => {
    if (url.includes('/auth?')) {
      return reply({ transaction: WebAuth.buildChallengeTx(bank.signer, bank.client, HOME, 300, bank.network, HOME) })
    }
    if (url.endsWith('/auth')) {
      signedIn.push(String(options?.body))
      return reply({ token: 'secret-token' })
    }
    if (url.endsWith('/interactive')) return reply({ url: bank.page, id: 'one' })
    const status = bank.statuses.length > 1 ? bank.statuses.shift() : bank.statuses[0]
    if (status instanceof Error) throw status
    return reply({ transaction: { status, stellar_transaction_id: HASH } })
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Lets the waiting pass quickly, and keeps an early failure from going unhandled. */
async function finish<T>(work: Promise<T>): Promise<T> {
  work.catch(() => undefined)
  await vi.runAllTimersAsync()
  return work
}

test('a top-up reports what really reached the wallet', async () => {
  bank.statuses = ['incomplete', 'pending_anchor', 'completed']
  const topUp = await start()
  expect(topUp.page).toBe(PAGE)
  expect(await finish(topUp.arrival(never))).toEqual({ amountBase: 45_000_000n, txHash: HASH })
  expect(testnet.fundIfMissing).toHaveBeenCalledWith(payer.publicKey())
})

test.each([
  ['the wrong key', () => (bank.signer = Keypair.random())],
  ['another network', () => (bank.network = Networks.PUBLIC)],
  ['another account', () => (bank.client = Keypair.random().publicKey())],
])('a sign-in request for %s is never signed', async (_name, change) => {
  change()
  await expect(start()).rejects.toThrow('Nothing was signed')
  expect(signedIn).toEqual([])
})

test.each(['https://stellar.org.evil.test/', 'https://evilstellar.org/', 'http://a.stellar.org/', 'javascript:alert(1)', 'nonsense'])(
  'the page %s is refused',
  async (page) => {
    bank.page = page
    await expect(start()).rejects.toThrow('did not open')
  },
)

test('a dropped connection does not end the wait', async () => {
  bank.statuses = [new TypeError('Failed to fetch'), 'completed']
  expect(await finish((await start()).arrival(never))).toMatchObject({ amountBase: 45_000_000n })
})

test.each(['error', 'expired', 'refunded'])('a transfer that ends as %s says so', async (status) => {
  bank.statuses = [status]
  await expect(finish((await start()).arrival(never))).rejects.toThrow('did not go through')
})

test('a transfer that never finishes stops after a while', async () => {
  bank.statuses = ['incomplete']
  await expect(finish((await start()).arrival(never))).rejects.toThrow('10 minutes')
})

test('the word of the service is not enough without the money', async () => {
  testnet.nativeBalance.mockReset().mockResolvedValue(100n)
  await expect(finish((await start()).arrival(never))).rejects.toThrow('has not reached')
})

test('cancelling stops the wait', async () => {
  bank.statuses = ['incomplete']
  const stop = new AbortController()
  const waiting = (await start()).arrival(stop.signal)
  waiting.catch(() => undefined)
  await vi.advanceTimersByTimeAsync(5000)
  stop.abort()
  await expect(waiting).rejects.toThrow('You stopped waiting')
  expect(vi.getTimerCount()).toBe(0)
})
