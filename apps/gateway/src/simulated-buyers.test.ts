import { createBuyer, registerChannel, type Message, type PaidChunk } from '@sachet/cli/client'
import { checkReceived, verifyStatement } from '@sachet/core'
import { Asset, Networks } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as t from './testing.js'

// Scripted buyers on a fake chain, with today's default prices. No real people and no test money.
const PRICE = 100_000n
const FEE = 25_000n
const DEPOSIT = 10_000_000n
const WORDS = ['Good', ' morning', ' ẹ káàárọ̀', ' ₦500', ' 🙂', '\n', ' how', ' far', '?', ' "quoted"', ' 日本語']

/** A small repeatable random source, so a failure can be run again. */
function random(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    return (state >>> 8) % below
  }
}

let gateway: Awaited<ReturnType<typeof t.startGateway>>
let answer: string[]
let chain: t.FakeChain

beforeEach(() => t.stubCommitmentKeyRead())
afterEach(async () => {
  await gateway.stop()
  vi.restoreAllMocks()
})

async function open(deposit = DEPOSIT) {
  chain = new t.FakeChain(Asset.native().contractId(Networks.TESTNET))
  gateway = await t.startGateway({
    env: { CHUNK_UNITS: '16', PRICE_PER_1K_UNITS_BASE: `${PRICE}`, OPENING_FEE_BASE: `${FEE}` },
    upstream: async function* () {
      yield* answer
      return undefined
    },
    chain,
  })
  chain.info.depositedBase = deposit
  const terms = { ...t.TERMS, chunkUnits: 16, pricePer1kUnitsBase: PRICE, openingFeeBase: FEE }
  const session = await registerChannel(gateway.root, terms, t.buyer, t.channelId, t.registration.openedTx)
  return createBuyer(gateway.root, session, t.buyer)
}

/** Asks one question. `stopAfter` leaves in the middle of the answer. */
async function ask(buyer: Awaited<ReturnType<typeof open>>, history: Message[], got: PaidChunk[], stopAfter = Infinity) {
  let pieces = 0
  for await (const chunk of buyer.ask(history)) {
    got.push(chunk)
    if (++pieces >= stopAfter) break
  }
}

/** Closes, then checks the bill, the change and the opening charge the way a careful buyer would. */
async function settle(buyer: Awaited<ReturnType<typeof open>>, got: PaidChunk[], deposit = DEPOSIT) {
  const { statement } = await buyer.close()
  if (!statement) throw new Error('no bill')
  const report = await verifyStatement(statement, async () => chain.closeRecord())
  expect(report.checks.flatMap(({ problems }) => problems)).toEqual([])
  expect(checkReceived(statement, got).problems).toEqual([])
  const units = got.map((chunk) => (BigInt(chunk.units) * PRICE + 999n) / 1000n)
  const expected = units.reduce((sum, price) => sum + price, FEE)
  expect(statement.totals.paidBase).toBe(expected)
  expect(statement.totals.paidBase + statement.totals.refundedBase).toBe(deposit)
}

const question = (content: string): Message[] => [{ role: 'user', content }]

describe('simulated buyers', () => {
  it('asks one tiny question and leaves', async () => {
    answer = ['Yes.']
    const buyer = await open()
    const got: PaidChunk[] = []
    await ask(buyer, question('Is it open?'), got)
    expect(got).toHaveLength(1)
    await settle(buyer, got)
  })

  it('writes in Yoruba, emoji and several lines', async () => {
    answer = WORDS
    const buyer = await open()
    const got: PaidChunk[] = []
    await ask(buyer, question('Ẹ káàárọ̀! 🙂\n₦500 dà?'), got)
    expect(got.map(({ text }) => text).join('')).toBe(WORDS.join(''))
    await settle(buyer, got)
  })

  it('deposits, asks nothing and gets everything back', async () => {
    answer = ['unused']
    const buyer = await open()
    await buyer.close()
    expect(chain.closes).toMatchObject([{ amountBase: 0n }])
  })

  it('spends the whole deposit, and is stopped before going over', async () => {
    answer = Array<string>(64).fill(' word')
    const deposit = 30_000n
    const buyer = await open(deposit)
    const got: PaidChunk[] = []
    await expect(ask(buyer, question('Tell me everything'), got)).rejects.toMatchObject({ code: 'spend_limit' })
    expect(got.at(-1)!.paidBase).toBeLessThanOrEqual(deposit)
    await settle(buyer, got, deposit)
  })

  it('presses close twice', async () => {
    answer = ['Hello']
    const buyer = await open()
    const got: PaidChunk[] = []
    await ask(buyer, question('hi'), got)
    await settle(buyer, got)
    await buyer.close()
    expect(chain.closes).toHaveLength(1)
  })

  it.each(Array.from({ length: 100 }, (_, seed) => seed + 1))('chats at random, buyer %i', async (seed) => {
    const pick = random(seed)
    const buyer = await open()
    const got: PaidChunk[] = []
    const history: Message[] = []
    for (let turn = pick(6) + 1; turn > 0; turn--) {
      answer = Array.from({ length: pick(70) + 1 }, () => WORDS[pick(WORDS.length)]!)
      history.push({ role: 'user', content: WORDS[pick(WORDS.length)]!.trim() || 'hi' })
      const before = got.length
      await ask(buyer, history, got, pick(3) === 0 ? pick(3) + 1 : Infinity)
      history.push({ role: 'assistant', content: got.slice(before).map(({ text }) => text).join('') })
    }
    await settle(buyer, got)
  })
})
