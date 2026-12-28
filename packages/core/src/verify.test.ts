import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { describe, expect, it } from 'vitest'
import { commitmentBytes } from './commitment.js'
import { signPiece } from './piece-signature.js'
import { paymentPrice } from './pricing.js'
import { buildStatement, parseStatement, serializeStatement } from './statement.js'
import { termsBytes } from './terms.js'
import type { CloseRecord, Statement } from './types.js'
import { hasNotes, verifyStatement, type VerificationReport } from './verify.js'

const signer = Keypair.random()
const channelId = StrKey.encodeContract(Buffer.alloc(32, 7))
const asset = StrKey.encodeContract(Buffer.alloc(32, 8))
const funder = Keypair.random().publicKey()
const recipient = Keypair.random().publicKey()
const at = '2026-12-23T09:00:00.000Z'
const PRICE_PER_1K = 1501n

const sign = (amount: bigint) => 
  Buffer.from(signer.sign(commitmentBytes(channelId, amount))).toString('hex')

/** Signs the statement's own price list, as the buyer does at registration. */
function signTerms(statement: Statement): Statement {
  statement.session.termsSignatureHex = Buffer.from(signer.sign(termsBytes(statement.session))).toString('hex')
  return statement
}

/** A valid statement: full chunks followed by one short chunk. */
function makeStatement(fullChunks = 2, openingFeeBase?: bigint): Statement {
  const priceList = { model: 'test', pricePer1kUnitsBase: PRICE_PER_1K, openingFeeBase, unitDefinition: 'one piece' }
  let total = 0n
  const chunks = [...Array<number>(fullChunks).fill(16), 5].map((units, index) => {
    const priceBase = paymentPrice(index === 0, units, priceList)
    total += priceBase
    return { seq: index + 1, units, textSha256: 'ab'.repeat(32), priceBase, cumulativeBase: total }
  })
  return signTerms(buildStatement({
    session: {
      id: 'test',
      channelId,
      funder,
      recipient,
      commitmentPubkey: Buffer.from(signer.rawPublicKey()).toString('hex'),
      asset,
      depositBase: 1_000_000n,
      priceList,
      chunkUnits: 16,
      openedTx: '11'.repeat(32),
      createdAt: at,
    },
    chunks,
    vouchers: chunks.map(({ seq, cumulativeBase }) => ({
      seq,
      cumulativeBase,
      signatureHex: sign(cumulativeBase),
      receivedAt: at,
    })),
    closeTxHash: '22'.repeat(32),
    generatedAt: at,
  }))
}

function closeFor(statement: Statement): CloseRecord {
  const { paidBase, refundedBase } = statement.totals
  return {
    successful: true,
    channelId,
    amountBase: paidBase,
    signatureHex: statement.vouchers.at(-1)?.signatureHex ?? '',
    transfers: [
      { from: channelId, to: recipient, asset, amountBase: paidBase },
      { from: channelId, to: funder, asset, amountBase: refundedBase },
    ],
  }
}

const honest = makeStatement()
const verify = (statement: Statement, close: CloseRecord | null = closeFor(honest)) =>
  verifyStatement(statement, async () => close)

/** What a bill leaves unproven, in the checker's own words. */
const notesOf = ({ checks }: VerificationReport) => checks.flatMap(({ note }) => note ?? [])

/** Claims far more pieces at a far lower price, so every sum still works. */
function relabel(statement: Statement): void {
  const times = Number(PRICE_PER_1K)
  statement.session.priceList.pricePer1kUnitsBase = 1n
  statement.session.chunkUnits *= times
  for (const chunk of statement.chunks) chunk.units *= times
  statement.totals.units *= times
}

describe('verifyStatement', () => {
  it('says so when the price list is not signed, so removing the signature hides nothing', async () => {
    const copy = structuredClone(honest)
    relabel(copy)
    const caught = (await verify(copy)).checks.filter(({ problems }) => problems.length > 0)
    expect(caught.map(({ name }) => name)).toEqual(['The buyer signed this price list'])
    delete copy.session.termsSignatureHex
    const report = await verify(copy)
    expect(report.ok).toBe(true)
    expect(notesOf(report)).toContain('The prices on this bill are not proven')
    expect(notesOf(await verify(honest))).not.toContain('The prices on this bill are not proven')
  })

  it('passes an honest statement after a JSON round trip', async () => {
    const report = await verify(parseStatement(serializeStatement(honest)))
    expect(report.checks.flatMap((check) => check.problems)).toEqual([])
    expect(report.ok).toBe(true)
  })

  it('passes a 200 chunk session', async () => {
    const long = makeStatement(200)
    expect((await verify(long, closeFor(long))).ok).toBe(true)
  })

  const tampers: [string, (statement: Statement) => void][] = [
    ['chunk units', (s) => void (s.chunks[0]!.units = 15)],
    ['chunk price', (s) => void (s.chunks[0]!.priceBase += 1n)],
    ['running total', (s) => void (s.chunks[1]!.cumulativeBase += 1n)],
    ['voucher amount', (s) => void (s.vouchers[1]!.cumulativeBase += 1n)],
    ['voucher signature', (s) => void (s.vouchers[0]!.signatureHex = '00'.repeat(64))],
    ['a removed chunk', (s) => void s.chunks.pop()],
    ['a removed chunk and voucher', (s) => void (s.chunks.pop(), s.vouchers.pop())],
    ['price list', (s) => void (s.session.priceList.pricePer1kUnitsBase = 3000n)],
    ['total units', (s) => void (s.totals.units += 1)],
    ['paid amount', (s) => void (s.totals.paidBase += 1n)],
    ['refund', (s) => void (s.totals.refundedBase += 1n)],
    ['deposit', (s) => void (s.session.depositBase += 1n)],
    ['recipient', (s) => void (s.session.recipient = funder)],
    ['token', (s) => void (s.session.asset = channelId)],
    ['model name', (s) => void (s.session.priceList.model = 'better')],
    ['opening transaction', (s) => void (s.session.openedTx = '33'.repeat(32))],
    ['price list signature', (s) => void (s.session.termsSignatureHex = '00'.repeat(64))],
    ['price and piece counts together', relabel],
  ]
  it.each(tampers)('fails when someone changes %s', async (_name, tamper) => {
    const copy = structuredClone(honest)
    tamper(copy)
    expect((await verify(copy)).ok).toBe(false)
  })

  const wrongCloses: [string, CloseRecord | null][] = [
    ['is missing', null],
    ['failed', { ...closeFor(honest), successful: false }],
    ['is for another channel', { ...closeFor(honest), channelId: asset }],
    ['paid another amount', { ...closeFor(honest), amountBase: 1n }],
    ['used another signature', { ...closeFor(honest), signatureHex: '00' }],
    ['refunded nobody', { ...closeFor(honest), transfers: closeFor(honest).transfers.slice(0, 1) }],
  ]
  it.each(wrongCloses)('fails when the closing transaction %s', async (_name, close) => {
    expect((await verify(honest, close)).ok).toBe(false)
  })
})

describe('parseStatement', () => {
  it('rejects unknown fields and amounts that are not whole numbers', () => {
    const json = JSON.parse(serializeStatement(honest)) as { totals: { paidBase: unknown }; extra?: number }
    expect(() => parseStatement(JSON.stringify({ ...json, extra: 1 }))).toThrow()
    json.totals.paidBase = '1.5'
    expect(() => parseStatement(JSON.stringify(json))).toThrow()
  })
})

describe('an opening charge', () => {
  const good = makeStatement(2, 25_000n)

  it('is accepted once, on the first payment', async () => {
    const report = await verifyStatement(parseStatement(serializeStatement(good)), async () => closeFor(good))
    expect(report.ok).toBe(true)
    expect(good.totals.paidBase).toBe(25_000n + makeStatement().totals.paidBase)
  })

  it.each([undefined, 0n, 24_999n, 50_000n])('is caught when the price list says %s', async (openingFeeBase) => {
    const bad = structuredClone(good)
    bad.session.priceList.openingFeeBase = openingFeeBase
    expect((await verifyStatement(bad, async () => closeFor(good))).ok).toBe(false)
  })

  it('is caught when it is taken again', async () => {
    let total = 0n
    const bad = structuredClone(good)
    bad.chunks[1]!.priceBase += 25_000n
    bad.chunks.forEach((chunk, index) => {
      total += chunk.priceBase
      chunk.cumulativeBase = total
      Object.assign(bad.vouchers[index]!, { cumulativeBase: total, signatureHex: sign(total) })
    })
    Object.assign(bad.totals, { paidBase: total, refundedBase: 1_000_000n - total })
    const report = await verifyStatement(bad, async () => closeFor(bad))
    expect(report.checks.filter(({ problems }) => problems.length > 0)).toMatchObject([
      { name: 'Chunk prices match the price list', problems: ['Chunk 2 costs 25025, expected 25'] },
    ])
  })
})

describe('a bill signed by the seller too', () => {
  const seller = Keypair.random()
  const unit = 'one piece'
  /** The same bill, paid to a seller who signs every line. */
  const signedBill = () => {
    const statement = makeStatement(2)
    statement.session.recipient = seller.publicKey()
    for (const chunk of statement.chunks) chunk.sellerSignatureHex = signPiece(seller, channelId, unit, chunk)
    return statement
  }
  const check = async (statement: Statement) => {
    const close = closeFor(statement)
    close.transfers[0]!.to = statement.session.recipient
    const report = await verifyStatement(parseStatement(serializeStatement(statement)), async () => close)
    const { ok, checks } = report
    return { ok, names: checks.map(({ name }) => name), problems: checks.flatMap(({ problems }) => problems), notes: notesOf(report), hasNotes: hasNotes(report) }
  }

  it('passes, with nothing left unproven', async () => {
    const { names, ...result } = await check(signedBill())
    expect(result).toEqual({ ok: true, problems: [], notes: [], hasNotes: false })
    expect(names).toContain('Seller signatures are valid')
  })

  it('says so when no line is signed, so removing every signature hides nothing', async () => {
    const statement = signedBill()
    for (const chunk of statement.chunks) delete chunk.sellerSignatureHex
    // Without a signature nothing holds the text either.
    statement.chunks[0]!.textSha256 = 'cd'.repeat(32)
    expect(await check(statement)).toMatchObject({ ok: true, notes: ['The seller did not sign this bill'], hasNotes: true })
  })

  it('fails when one line loses its signature', async () => {
    const statement = signedBill()
    delete statement.chunks[1]!.sellerSignatureHex
    expect(await check(statement)).toMatchObject({ ok: false, problems: ['Piece 2 is not signed by the seller'] })
  })

  it('fails when a line is changed after the seller signed it, even if the sums still add up', async () => {
    const statement = signedBill()
    statement.chunks[1]!.textSha256 = 'cd'.repeat(32)
    expect(await check(statement)).toMatchObject({ ok: false, problems: ['Piece 2 is not signed by the seller'] })
  })
})
