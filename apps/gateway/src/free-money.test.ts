import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as t from './testing.js'

const address = Keypair.random().publicKey()
let gateway: Awaited<ReturnType<typeof t.startGateway>>
let friendbot: () => Promise<Response>
let asked: string[]

beforeEach(async () => {
  asked = []
  friendbot = async () => new Response('{}')
  const real = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).startsWith('https://friendbot.stellar.org/')) return real(input, init)
    asked.push(String(input))
    return friendbot()
  })
  gateway = await t.startGateway()
})
afterEach(async () => {
  await gateway.stop()
  vi.unstubAllGlobals()
})

it('funds a buyer’s test wallet through Stellar’s service', async () => {
  expect((await gateway.post('/test-money', { address })).status).toBe(200)
  expect(asked).toEqual([`https://friendbot.stellar.org/?addr=${address}`])
})

it('counts a wallet that already has its test money as done', async () => {
  friendbot = async () => new Response('{"detail":"account already funded to starting balance"}', { status: 400 })
  expect((await gateway.post('/test-money', { address })).status).toBe(200)
})

it.each([
  ['is down', async () => new Response('no', { status: 502 })],
  ['cannot be reached', async () => Promise.reject(new TypeError('fetch failed'))],
])('says so when the service %s', async (_name, answer) => {
  friendbot = answer
  const response = await gateway.post('/test-money', { address })
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ code: 'no_test_money' })
})

it('refuses anything that is not a wallet address, and too many requests', async () => {
  expect((await gateway.post('/test-money', { address: 'x&addr=y' })).status).toBe(400)
  expect(asked).toEqual([])
  for (let i = 0; i < 4; i++) await gateway.post('/test-money', { address })
  expect((await gateway.post('/test-money', { address })).status).toBe(429)
})
