import { readFileSync } from 'node:fs'
import type { GatewayInfo } from '@sachet/cli/client'
import { parseProof } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Approve } from './wallet.js'

const items = vi.hoisted(() => {
  const stored = new Map<string, string>()
  vi.stubGlobal('window', { location: { origin: 'http://sachet.test' } })
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  })
  return stored
})
const testnet = vi.hoisted(() => ({
  accountExists: vi.fn(),
  nativeBalance: vi.fn(),
  fundIfMissing: vi.fn(),
  finishDeployment: vi.fn(),
  finishRecovery: vi.fn(),
  startRecovery: vi.fn(),
  server: {},
}))
const client = vi.hoisted(() => ({ openSession: vi.fn(), registerChannel: vi.fn() }))
vi.mock('@sachet/cli/testnet', () => testnet)
vi.mock('@sachet/cli/client', () => ({ ...client, createBuyer: vi.fn(), GatewayError: class extends Error {} }))

const { beginRecovery, EmptyWallet, explain, isUnfinished, load, open, payerAddress, readyTestWallet, save } = await import('./session.js')

const info = {} as GatewayInfo
const wallet = { id: 'varial' as const, address: Keypair.random().publicKey() }
const approve: Approve = (_wallet, _needsClick, ask) => ask()
const DEPOSIT = 10_000_000n
const session = { id: 's', channelId: 'C1', openedTx: 'tx' }
const openWith = (payer: typeof wallet | null) => open(info, DEPOSIT, () => undefined, load(), payer, approve)

type OpenArguments = Parameters<typeof import('@sachet/cli/client').openSession>

beforeEach(() => {
  items.clear()
  vi.resetAllMocks()
  testnet.accountExists.mockResolvedValue(true)
  testnet.nativeBalance.mockResolvedValue(1_000_000_000n)
  client.registerChannel.mockResolvedValue(session)
  client.openSession.mockImplementation(async (...[, , , , onDeployed, onSigned]: OpenArguments) => {
    onSigned?.('signed deposit')
    onDeployed?.('C1', 'tx')
    return session
  })
})

test('a connected wallet pays, and no wallet secret is saved', async () => {
  const saved = await openWith(wallet)
  expect(client.openSession.mock.calls[0]?.[2]).toMatchObject({ funder: { address: wallet.address } })
  expect(payerAddress(saved)).toBe(wallet.address)
  expect(load()).toMatchObject({ funderSecret: null, wallet, pendingDeposit: null, deposit: { channelId: 'C1' } })
  expect(testnet.fundIfMissing).not.toHaveBeenCalled()
})

test('the free test wallet still works', async () => {
  const saved = await openWith(null)
  expect(testnet.fundIfMissing).toHaveBeenCalledWith(payerAddress(saved))
  expect(client.openSession.mock.calls[0]?.[2].funder).toBeInstanceOf(Keypair)
})

test('an empty or nearly empty wallet is stopped before anything is signed', async () => {
  testnet.accountExists.mockResolvedValue(false)
  await expect(openWith(wallet)).rejects.toBeInstanceOf(EmptyWallet)
  testnet.accountExists.mockResolvedValue(true)
  testnet.nativeBalance.mockResolvedValue(DEPOSIT)
  await expect(openWith(wallet)).rejects.toThrow('at least 3 test XLM')
  expect(client.openSession).not.toHaveBeenCalled()
})

test('after saying no, the buyer can pick another way to pay', async () => {
  client.openSession.mockRejectedValueOnce(new Error('You said no'))
  await expect(openWith(wallet)).rejects.toThrow('You said no')
  expect(isUnfinished(load())).toBe(false)
  expect((await openWith(null)).wallet).toBeNull()
})

test('a page that closed while sending finds its deposit instead of making a second one', async () => {
  client.openSession.mockImplementationOnce(async (...[, , , , , onSigned]: OpenArguments) => {
    onSigned?.('signed deposit')
    throw new Error('connection lost')
  })
  await expect(openWith(wallet)).rejects.toThrow('connection lost')
  expect(isUnfinished(load())).toBe(true)

  testnet.finishDeployment.mockResolvedValue({ channel: 'C1', openHash: 'tx' })
  const saved = await openWith(null)
  expect(testnet.finishDeployment).toHaveBeenCalledWith('signed deposit')
  expect(client.openSession).toHaveBeenCalledOnce()
  expect(saved).toMatchObject({ wallet, deposit: { channelId: 'C1', openedTx: 'tx' }, session })
})

test('a deposit that can never go through lets the buyer start again', async () => {
  client.openSession.mockImplementationOnce(async (...[, , , , , onSigned]: OpenArguments) => {
    onSigned?.('signed deposit')
    throw new Error('connection lost')
  })
  await expect(openWith(wallet)).rejects.toThrow('connection lost')
  testnet.finishDeployment.mockResolvedValue(null)
  await expect(openWith(wallet)).rejects.toThrow('start again')
  expect(isUnfinished(load())).toBe(false)
})

test('sessions saved before wallets existed still open and recover', async () => {
  const funder = Keypair.random()
  items.set(
    'sachet:session',
    JSON.stringify({
      funderSecret: funder.secret(),
      commitmentSecret: Keypair.random().secret(),
      deposit: { channelId: 'C1', openedTx: 'tx' },
      session: null,
      turns: [],
      closed: null,
      recoverFrom: null,
    }),
  )
  const saved = await openWith(wallet)
  expect(payerAddress(saved)).toBe(funder.publicKey())
  await beginRecovery(saved, approve)
  expect(testnet.startRecovery.mock.calls[0]?.[1]).toBeInstanceOf(Keypair)
})

test('a connected wallet approves taking the deposit back', async () => {
  await beginRecovery(await openWith(wallet), approve)
  expect(testnet.startRecovery).toHaveBeenCalledWith('C1', expect.objectContaining({ address: wallet.address }))
})

test.each([
  [new TypeError('Failed to fetch'), 'Could not connect. Check your internet, wait a minute, then try again.'],
  [new Error('Request failed with status code 503'), 'Stellar is not answering. Wait a minute, then try again.'],
  [Object.assign(new Error('[{"code":"invalid_type"}]'), { name: 'ZodError' }), 'Something went wrong. Try again.'],
  [new Error('You cancelled. Nothing was sent.'), 'You cancelled. Nothing was sent.'],
])('explains %s in plain words', (error, words) => {
  expect(explain(error)).toBe(words)
})

test('the test wallet that was topped up is the one that pays, also after a reload', async () => {
  const address = payerAddress(readyTestWallet(null))
  expect(payerAddress(readyTestWallet(load()))).toBe(address)
  expect(payerAddress(await openWith(null))).toBe(address)
})

test('a top-up never replaces a session that holds a deposit', async () => {
  const saved = await openWith(null)
  expect(() => readyTestWallet(saved)).toThrow('still holds a deposit')
  expect(load()).toMatchObject({ commitmentSecret: saved.commitmentSecret })
})

test('a saved chat keeps text that looks like a number with an n', async () => {
  const saved = await openWith(null)
  const chunk = { seq: 1, units: 2, text: '2n', paidBase: 26_600n, priceBase: 26_600n }
  save({ ...saved, turns: [{ role: 'user', text: '5n' }, { role: 'assistant', chunks: [chunk] }] })
  expect(load()?.turns).toEqual([{ role: 'user', text: '5n' }, { role: 'assistant', chunks: [chunk] }])
})

test('a proof of overcharging survives a reload, and older sessions have none', async () => {
  const saved = await openWith(null)
  expect(saved.proof).toBeNull()
  const proof = parseProof(readFileSync(new URL('../../../docs/sample-proof.json', import.meta.url), 'utf8'))
  save({ ...saved, proof })
  expect(load()?.proof).toEqual(proof)
  const older = JSON.parse(items.get('sachet:session') ?? '{}') as Record<string, unknown>
  delete older['proof']
  items.set('sachet:session', JSON.stringify(older))
  expect(load()).toMatchObject({ proof: null, session })
})
