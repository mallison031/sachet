import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { describe, expect, it } from 'vitest'
import { createBill, parseStatement, serializeStatement, signPayment, termsBytes, verifyStatement } from './index.js'
import type { BillLines, CloseRecord, Statement, StatementSession } from './index.js'

// A seller that is not our chat: it sells translated sentences, one per payment, with the add-on
// described in docs/BILL_FORMAT.md. The chain is pretend, so nothing is spent.
const [buyer, seller] = [Keypair.random(), Keypair.random()]
const channelId = StrKey.encodeContract(Buffer.alloc(32, 7))
const sign = (bytes: Buffer) => Buffer.from(buyer.sign(bytes)).toString('hex')
const pay = (total: bigint) => signPayment(buyer, channelId, total)
const CLOSE_TX = '22'.repeat(32)

const terms = {
  channelId,
  openedTx: '11'.repeat(32),
  chunkUnits: 1,
  priceList: { model: 'translator', pricePer1kUnitsBase: 5_000_000n, openingFeeBase: 25_000n, unitDefinition: 'one translated sentence' },
}
const session: StatementSession = {
  id: 'job-1',
  funder: Keypair.random().publicKey(),
  recipient: seller.publicKey(),
  commitmentPubkey: Buffer.from(buyer.rawPublicKey()).toString('hex'),
  asset: StrKey.encodeContract(Buffer.alloc(32, 8)),
  depositBase: 10_000_000n,
  // The buyer signs the price list once.
  termsSignatureHex: sign(termsBytes(terms)),
  createdAt: '2026-12-27T09:00:00.000Z',
  ...terms,
}

/** Sells sentences the way a buyer and seller would, and returns the bill. */
function sell(sentences: string[], saved?: BillLines) {
  const bill = createBill(session, seller, saved)
  let paid = saved?.vouchers.at(-1)?.cumulativeBase ?? 0n
  const pieces = sentences.map((text) => {
    paid += bill.price(1)
    return bill.add({ units: 1, text, signatureHex: pay(paid) })
  })
  return { bill, pieces, paid }
}

const check = ({ session, totals, vouchers, ...rest }: Statement) => {
  const { recipient, funder, asset } = session
  const close: CloseRecord = {
    successful: true,
    channelId,
    amountBase: totals.paidBase,
    signatureHex: vouchers.at(-1)?.signatureHex ?? '',
    transfers: [
      { from: channelId, to: recipient, asset, amountBase: totals.paidBase },
      { from: channelId, to: funder, asset, amountBase: totals.refundedBase },
    ],
  }
  return verifyStatement(parseStatement(serializeStatement({ session, totals, vouchers, ...rest })), async () => close)
}

describe('a seller that uses the add-on', () => {
  const { bill, pieces, paid } = sell(['Bonjour.', 'Merci.', 'Au revoir.'])
  const statement = bill.finish(CLOSE_TX)

  it('gives a bill signed by both sides that passes every check', async () => {
    expect(paid).toBe(40_000n)
    expect(pieces[1]).toEqual({ seq: 2, units: 1, text: 'Merci.', paidBase: '35000', sellerSignatureHex: expect.stringMatching(/^[0-9a-f]{128}$/) as string })
    const { ok, checks } = await check(statement)
    expect(checks.flatMap(({ problems }) => problems)).toEqual([])
    expect(checks.every(({ note }) => note === undefined)).toBe(true)
    expect(checks.map(({ name }) => name)).toContain('Seller signatures are valid')
    expect(ok).toBe(true)
  })

  it.each([
    ['price', { pricePer1kUnitsBase: 10_000_000n }],
    ['unit', { unitDefinition: 'one translated word' }],
  ])('cannot change the %s afterwards', async (_what, change) => {
    const priceList = { ...session.priceList, ...change }
    const { ok, checks } = await check({ ...statement, session: { ...session, priceList } })
    expect(ok).toBe(false)
    expect(checks.flatMap(({ problems }) => problems)).toContain('The buyer signed a different price list')
  })

  it('carries on after a restart from the lines it saved', async () => {
    const first = sell(['Bonjour.'])
    const saved = JSON.parse(JSON.stringify(first.bill.lines(), (_key, value: unknown) => (typeof value === 'bigint' ? `${value}` : value)), (key, value: unknown) =>
      key.endsWith('Base') ? BigInt(value as string) : value) as BillLines
    const { bill: again } = sell(['Merci.', 'Au revoir.'], saved)
    const second = again.finish(CLOSE_TX)
    expect(second.chunks).toEqual(statement.chunks)
    expect((await check(second)).ok).toBe(true)
  })
})

describe('the add-on refuses', () => {
  it('a payment for any other total, and records nothing', () => {
    const bill = createBill(session, seller)
    for (const total of [29_999n, 30_001n]) {
      expect(() => bill.add({ units: 1, text: 'Bonjour.', signatureHex: pay(total) })).toThrow('did not sign for')
    }
    expect(bill.lines()).toEqual({ chunks: [], vouchers: [] })
    expect(() => bill.finish(CLOSE_TX)).toThrow('Nothing was sold')
  })

  it('more units than the buyer agreed to pay for at once', () => {
    expect(() => createBill(session, seller).price(2)).toThrow('at most 1')
  })

  it('a key that is not the account the channel pays', () => {
    expect(() => createBill(session, Keypair.random())).toThrow('does not match')
  })
})
