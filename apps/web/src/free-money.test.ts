import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const testnet = vi.hoisted(() => ({ fundIfMissing: vi.fn() }))
vi.mock('@sachet/cli/testnet', () => testnet)
const { getTestMoney } = await import('./free-money.js')

const ask = vi.fn()
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('window', { location: { origin: 'http://sachet.test' } })
  vi.stubGlobal('fetch', ask)
})
afterEach(() => vi.unstubAllGlobals())

test('a buyer who can reach Stellar’s service never asks the server', async () => {
  await getTestMoney('GA')
  expect(ask).not.toHaveBeenCalled()
})

test('a buyer who cannot reach it gets the money through the server', async () => {
  testnet.fundIfMissing.mockRejectedValue(new Error('not answering'))
  ask.mockResolvedValue(new Response('{}'))
  await getTestMoney('GA')
  expect(ask).toHaveBeenCalledWith('http://sachet.test/v1/test-money', expect.objectContaining({ method: 'POST', body: '{"address":"GA"}' }))
})

test('when both fail, the buyer sees the first reason', async () => {
  testnet.fundIfMissing.mockRejectedValue(new Error('not answering'))
  ask.mockResolvedValueOnce(new Response('{}', { status: 503 })).mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await expect(getTestMoney('GA')).rejects.toThrow('not answering')
  await expect(getTestMoney('GA')).rejects.toThrow('not answering')
})
