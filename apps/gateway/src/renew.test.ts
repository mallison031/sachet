import { createBuyer, GatewayError, OverchargeError, openSession, registerChannel, type Buyer, type GatewayInfo, type Message, type PaidChunk } from '@sachet/cli/client'
import { createRenewingBuyer, requireSameOffer } from '@sachet/cli/renew'
import type { OverchargeProof } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, expect, it, vi } from 'vitest'
import * as t from './testing.js'

const HI: Message[] = [{ role: 'user', content: 'hi' }]
const piece = (priceBase: bigint): PaidChunk => ({ seq: 1, units: 4, text: 'abcd', priceBase, paidBase: priceBase })
const closed = () => new GatewayError('session_closed', 'closed')

async function collect(answer: AsyncIterable<PaidChunk>): Promise<PaidChunk[]> {
  const chunks: PaidChunk[] = []
  for await (const chunk of answer) chunks.push(chunk)
  return chunks
}

/** A session that sells one piece per question until it is `expired`. */
function fakeSession(priceBase: bigint) {
  const session = { expired: false, close: vi.fn(), async *ask() {
    if (session.expired) throw closed()
    yield piece(priceBase)
  } }
  return session
}

function setup(priceBase = 30n) {
  const sessions = [fakeSession(priceBase)]
  const open = vi.fn<(depositBase: bigint) => Promise<Buyer>>(async () => {
    sessions.push(fakeSession(priceBase))
    return sessions.at(-1)!
  })
  const finish = vi.fn<(buyer: Buyer, received: PaidChunk[]) => Promise<void>>(async () => undefined)
  const buyer = createRenewingBuyer({ buyer: sessions[0]!, depositBase: 100n, minimumBase: 30n, open, finish })
  const ask = () => collect(buyer.ask(HI))
  return { sessions, open, finish, buyer, ask }
}

afterEach(() => vi.restoreAllMocks())

it('opens again with only what was left, and saves a bill for each session', async () => {
  const { sessions, open, finish, buyer, ask } = setup()
  await ask()
  sessions[0]!.expired = true
  expect(await ask()).toHaveLength(1)
  sessions[1]!.expired = true
  await ask()
  await buyer.stop()
  expect(open.mock.calls).toEqual([[70n], [40n]])
  expect(finish.mock.calls.map(([session, received]) => [sessions.indexOf(session as never), received.length])).toEqual([[0, 1], [1, 1], [2, 1]])
})

it('stops at the first deposit, however many sessions there were', async () => {
  const { sessions, open, buyer, ask } = setup(40n)
  await ask()
  await ask()
  sessions[0]!.expired = true
  await expect(ask()).rejects.toMatchObject({ code: 'spend_limit' })
  await buyer.stop()
  expect(open).not.toHaveBeenCalled()
})

it('never deposits twice when opening fails, and saves the old bill once', async () => {
  const { sessions, open, finish, buyer, ask } = setup()
  open.mockRejectedValue(new GatewayError('terms_changed', 'changed'))
  sessions[0]!.expired = true
  await expect(ask()).rejects.toMatchObject({ code: 'terms_changed' })
  await expect(ask()).rejects.toThrow('Restart pnpm proxy')
  await buyer.stop()
  expect(open).toHaveBeenCalledTimes(1)
  expect(finish).toHaveBeenCalledTimes(1)
})

it('closes a session that was still opening when the person stopped', async () => {
  const { sessions, open, finish, buyer, ask } = setup()
  let ready: () => void = () => undefined
  const waiting = new Promise<void>((resolve) => {
    ready = resolve
  })
  open.mockImplementation(async () => {
    await waiting
    sessions.push(fakeSession(30n))
    return sessions[1]!
  })
  sessions[0]!.expired = true
  const asking = ask()
  await vi.waitFor(() => expect(open).toHaveBeenCalled())
  const stopping = buyer.stop()
  ready()
  expect(await asking).toEqual([])
  await stopping
  expect(finish.mock.calls.map(([session]) => sessions.indexOf(session as never))).toEqual([0, 1])
})

it('passes on other problems without opening anything', async () => {
  const { sessions, open, ask } = setup()
  vi.spyOn(sessions[0]!, 'ask').mockImplementation(() => {
    throw new GatewayError('overpriced', 'no')
  })
  await expect(ask()).rejects.toMatchObject({ code: 'overpriced' })
  expect(open).not.toHaveBeenCalled()
})

it('counts a padded piece as spent, and keeps it for the bill', async () => {
  const { sessions, open, finish, ask } = setup()
  const chunk = piece(30n)
  sessions[0]!.ask = async function* () {
    if (sessions[0]!.expired) throw closed()
    yield* []
    throw new OverchargeError({ piece: { units: 4 }, text: 'ab' } as OverchargeProof, chunk)
  }
  await expect(ask()).rejects.toMatchObject({ code: 'wrong_charge' })
  sessions[0]!.expired = true
  await ask()
  expect(open).toHaveBeenCalledWith(70n)
  expect(finish).toHaveBeenCalledWith(sessions[0], [chunk])
})

it('recognises a session that a real gateway closed', async () => {
  t.stubCommitmentKeyRead()
  const gateway = await t.startGateway({ env: { IDLE_CLOSE_MS: '1' } })
  const session = await registerChannel(gateway.root, t.TERMS, t.buyer, t.channelId, t.registration.openedTx)
  const open = vi.fn(async () => fakeSession(1n))
  const finish = vi.fn(async (closing: Buyer) => void (await closing.close()))
  const buyer = createRenewingBuyer({ buyer: createBuyer(gateway.root, session, t.buyer), depositBase: 100n, minimumBase: 4n, open, finish })
  await collect(buyer.ask(HI))
  await new Promise((resolve) => setTimeout(resolve, 10))
  await gateway.sessions.closeIdleSessions()
  await collect(buyer.ask(HI))
  await gateway.stop()
  // The answer cost 6.
  expect(open).toHaveBeenCalledWith(94n)
})

const offer = { pricePer1kUnitsBase: 1000n, openingFeeBase: 10n, chunkUnits: 16, model: 'a', unitDefinition: 'one' } as GatewayInfo

it('does not deposit again when anything in the offer changed', () => {
  expect(() => requireSameOffer(offer, { ...offer })).not.toThrow()
  for (const change of [{ pricePer1kUnitsBase: 999n }, { openingFeeBase: 11n }, { model: 'b' }, { chunkUnits: 8 }, { unitDefinition: 'two' }, { recipient: 'G' }]) {
    expect(() => requireSameOffer(offer, { ...offer, ...change })).toThrow('Restart pnpm proxy')
  }
})

it('refuses to lock a deposit that cannot buy the first piece', async () => {
  const keys = { funder: Keypair.random(), commitmentKey: Keypair.random() }
  const network = vi.spyOn(globalThis, 'fetch')
  // One full piece costs 16 and opening costs 10.
  await expect(openSession('http://localhost', offer, keys, 25n)).rejects.toMatchObject({ code: 'deposit_too_small' })
  expect(network).not.toHaveBeenCalled()
})
