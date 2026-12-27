import { createHash } from 'node:crypto'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { expect, it } from 'vitest'
import { buildStatement, commitmentBytes, parseStatement, paymentPrice, serializeStatement, termsBytes, verifyStatement } from './index.js'
import type { Chunk, CloseRecord, Statement, Voucher } from './index.js'

// A seller that is not our chat: it sells translated sentences, one per payment.
// docs/BILL_FORMAT.md describes these steps. The chain is pretend, so nothing is spent.
const buyer = Keypair.random()
const [funder, recipient] = [Keypair.random().publicKey(), Keypair.random().publicKey()]
const channelId = StrKey.encodeContract(Buffer.alloc(32, 7))
const asset = StrKey.encodeContract(Buffer.alloc(32, 8))
const at = '2026-12-27T09:00:00.000Z'
const depositBase = 10_000_000n
const sign = (bytes: Buffer) => Buffer.from(buyer.sign(bytes)).toString('hex')

function sellTranslations(sentences: string[]): { bill: Statement; closed: CloseRecord } {
  // 1. The buyer signs the price list once.
  const priceList = { model: 'translator', pricePer1kUnitsBase: 5_000_000n, unitDefinition: 'one translated sentence' }
  const terms = { channelId, openedTx: '11'.repeat(32), chunkUnits: 1, priceList }
  const termsSignatureHex = sign(termsBytes(terms))

  // 2. For each item, the buyer signs the new running total and the seller keeps it.
  const chunks: Chunk[] = []
  const vouchers: Voucher[] = []
  let cumulativeBase = 0n
  for (const [index, sentence] of sentences.entries()) {
    const seq = index + 1
    const priceBase = paymentPrice(seq === 1, 1, priceList)
    cumulativeBase += priceBase
    const textSha256 = createHash('sha256').update(sentence).digest('hex')
    chunks.push({ seq, units: 1, textSha256, priceBase, cumulativeBase })
    vouchers.push({ seq, cumulativeBase, signatureHex: sign(commitmentBytes(channelId, cumulativeBase)), receivedAt: at })
  }

  // 3. The seller closes the channel with the last signature, then writes the bill.
  const commitmentPubkey = Buffer.from(buyer.rawPublicKey()).toString('hex')
  const session = { id: 'job-1', funder, recipient, commitmentPubkey, asset, depositBase, termsSignatureHex, createdAt: at, ...terms }
  const bill = buildStatement({ session, chunks, vouchers, closeTxHash: '22'.repeat(32), generatedAt: at })
  const closed: CloseRecord = {
    successful: true,
    channelId,
    amountBase: cumulativeBase,
    signatureHex: vouchers.at(-1)?.signatureHex ?? '',
    transfers: [
      { from: channelId, to: recipient, asset, amountBase: cumulativeBase },
      { from: channelId, to: funder, asset, amountBase: depositBase - cumulativeBase },
    ],
  }
  return { bill, closed }
}

const { bill, closed } = sellTranslations(['Bonjour.', 'Merci.', 'Au revoir.'])
const check = (statement: Statement) => verifyStatement(parseStatement(serializeStatement(statement)), async () => closed)

it('checks a bill from a seller that is not our chat', async () => {
  const { ok, checks } = await check(bill)
  expect(checks.flatMap(({ problems }) => problems)).toEqual([])
  expect(checks.every(({ note }) => note === undefined)).toBe(true)
  expect(ok).toBe(true)
})

it.each([
  ['price', { pricePer1kUnitsBase: 10_000_000n }],
  ['unit', { unitDefinition: 'one translated word' }],
])('refuses that bill when the seller changes the %s', async (_what, change) => {
  const priceList = { ...bill.session.priceList, ...change }
  const { ok, checks } = await check({ ...bill, session: { ...bill.session, priceList } })
  expect(ok).toBe(false)
  expect(checks.flatMap(({ problems }) => problems)).toContain('The buyer signed a different price list')
})
