import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { describe, expect, it } from 'vitest'
import { commitmentBytes } from './commitment.js'
import { chunkPrice } from './pricing.js'
import { buildStatement, parseStatement, serializeStatement } from './statement.js'
import type { CloseRecord, Statement } from './types.js'
import { verifyStatement } from './verify.js'

const signer = Keypair.random()
const channelId = StrKey.encodeContract(Buffer.alloc(32, 7))
const asset = StrKey.encodeContract(Buffer.alloc(32, 8))
const funder = Keypair.random().publicKey()
const recipient = Keypair.random().publicKey()
const at = '2026-12-23T09:00:00.000Z'
const PRICE_PER_1K = 1501n

const sign = (amount: bigint) => 
  Buffer.from(signer.sign(commitmentBytes(channelId, amount))).toString('hex')

/** A valid statement: full chunks followed by one short chunk. */
function makeStatement(fullChunks = 2): Statement {
  let total = 0n
  const chunks = [...Array<number>(fullChunks).fill(16), 5].map((units, index) => {
    const priceBase = chunkPrice(units, PRICE_PER_1K)
    total += priceBase
    return { seq: index + 1, units, textSha256: 'ab'.repeat(32), priceBase, cumulativeBase: total }
  })
  return buildStatement({
    session: {
      id: 'test',
      channelId,
      funder,
      recipient,
      commitmentPubkey: Buffer.from(signer.rawPublicKey()).toString('hex'),
      asset,
      depositBase: 1_000_000n,
      priceList: { model: 'test', pricePer1kUnitsBase: PRICE_PER_1K, unitDefinition: 'one piece' },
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
  })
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

describe('verifyStatement', () => {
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
