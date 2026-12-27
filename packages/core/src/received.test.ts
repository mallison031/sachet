import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { checkReceived, type ReceivedChunk } from './received.js'
import { parseStatement } from './statement.js'
import { countCharacters, UNIT_DEFINITION } from './terms.js'

// An older bill, sold by the piece. Its lines cannot be counted from the text.
const sample = parseStatement(readFileSync(new URL('../../../docs/piece-statement.json', import.meta.url), 'utf8'))
const received: ReceivedChunk[] = sample.chunks.map(({ seq, units, priceBase }) => ({
  seq,
  units,
  priceBase,
  text: `piece ${seq} ẹ̀kọ́ 🙂`,
}))
const statement = {
  ...sample,
  chunks: sample.chunks.map((chunk, index) => ({
    ...chunk,
    textSha256: createHash('sha256').update(received[index]!.text).digest('hex'),
  })),
}
const last = received.at(-1)!
const others = received.slice(0, -1)

it('accepts a bill for exactly what arrived', () => {
  expect(checkReceived(statement, received).problems).toEqual([])
})

it.each([
  ['different text', [...others, { ...last, text: 'other' }], 'different text'],
  ['a different unit count', [...others, { ...last, units: last.units + 1 }], 'units'],
  ['a different price', [...others, { ...last, priceBase: last.priceBase + 1n }], 'the price was'],
  ['a piece that never arrived', others, 'never arrived'],
  ['a missing line', [...received, { ...last, seq: last.seq + 1 }], 'not on the bill'],
])('finds %s', (_name, chunks, problem) => {
  const { problems } = checkReceived(statement, chunks)
  expect(problems).toHaveLength(1)
  expect(problems[0]).toContain(problem)
})

it('finds a payment billed for more characters than arrived', () => {
  const priceList = { ...statement.session.priceList, unitDefinition: UNIT_DEFINITION }
  const billFor = (extra: number) => {
    const chunks = received.map((chunk) => ({ ...chunk, units: countCharacters(chunk.text) + (chunk.seq === 1 ? extra : 0) }))
    const lines = statement.chunks.map((line, index) => ({ ...line, units: chunks[index]!.units }))
    return checkReceived({ ...statement, session: { ...statement.session, priceList }, chunks: lines }, chunks).problems
  }
  expect(billFor(0)).toEqual([])
  expect(billFor(1)).toEqual([expect.stringContaining('Piece 1 is billed as')])
})

it('finds a line that lost the signature the seller gave with the piece', () => {
  const signed = received.map((chunk) => ({ ...chunk, sellerSignatureHex: 'ab'.repeat(64) }))
  const lines = statement.chunks.map((line) => ({ ...line, sellerSignatureHex: 'ab'.repeat(64) }))
  expect(checkReceived({ ...statement, chunks: lines }, signed).problems).toEqual([])
  expect(checkReceived({ ...statement, chunks: [{ ...lines[0]!, sellerSignatureHex: undefined }, ...lines.slice(1)] }, signed).problems).toEqual([
    'Piece 1 lost the seller’s signature',
  ])
})
