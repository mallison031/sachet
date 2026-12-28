import { readFileSync } from 'node:fs'
import { checkProof, verifyStatement, type CloseRecord } from '@sachet/core'
import { describe, expect, it } from 'vitest'
import { billVerdict, doublePrices, readBill, readProof } from './bill.js'
import { plainName } from './check-names.js'

const sample = readBill(readFileSync(new URL('../../../docs/sample-statement.json', import.meta.url), 'utf8'))
const { session, vouchers, totals } = sample
/** What Stellar recorded for the sample bill. */
const closed: CloseRecord = {
  successful: true,
  channelId: session.channelId,
  amountBase: totals.paidBase,
  signatureHex: vouchers.at(-1)?.signatureHex ?? '',
  transfers: [
    { from: session.channelId, to: session.recipient, asset: session.asset, amountBase: totals.paidBase },
    { from: session.channelId, to: session.funder, asset: session.asset, amountBase: totals.refundedBase },
  ],
}
const failed = async (bill: typeof sample) =>
  (await verifyStatement(bill, async () => closed)).checks.filter(({ problems }) => problems.length > 0).map(({ name }) => name)

describe('checking a bill', () => {
  it('has everyday words for every check', async () => {
    const { checks } = await verifyStatement(sample, async () => closed)
    expect(checks.filter(({ name }) => plainName(name) === name)).toEqual([])
  })

  it('passes the real sample', async () => {
    expect(await failed(sample)).toEqual([])
  })

  it('catches doubled prices by signatures and chain only, because the sums still add up', async () => {
    expect(await failed(doublePrices(sample))).toEqual(['The buyer signed this price list', 'Voucher signatures are valid', 'Seller signatures are valid', 'Closing transaction matches the chain'])
  })

  it('sums up each kind of bill in one line', async () => {
    const verdict = async (bill: typeof sample) => billVerdict(await verifyStatement(bill, async () => closed))
    expect(await verdict(sample)).toBe('This bill matches Stellar’s records')
    expect(await verdict(doublePrices(sample))).toBe('Do not trust this bill')
    const stripped = { ...sample, chunks: sample.chunks.map((chunk) => ({ ...chunk, sellerSignatureHex: undefined })) }
    expect(await verdict(stripped)).toBe('The payments match Stellar’s records, but part of this bill is not proven')
  })

  it('explains a file that is not a bill', () => {
    expect(() => readBill('hello')).toThrow('not a Sachet bill')
    expect(() => readBill('{}')).toThrow('not a Sachet bill')
  })
})

describe('checking a proof', () => {
  const text = readFileSync(new URL('../../../docs/sample-proof.json', import.meta.url), 'utf8')
  const proof = readProof(text)

  it('proves the real sample, from our own seller that we made cheat', async () => {
    expect(await checkProof(proof, async () => proof.seller)).toMatchObject({ isProven: true, billed: 12, received: 10 })
  })

  it('explains a damaged file', () => {
    expect(() => readProof(text.replace('"units": 12', '"units": "many"'))).toThrow('damaged')
  })
})
