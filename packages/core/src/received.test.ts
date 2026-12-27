import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { checkReceived, describePieces, type ReceivedChunk } from './received.js'
import { parseStatement } from './statement.js'

const sample = parseStatement(readFileSync(new URL('../../../docs/sample-statement.json', import.meta.url), 'utf8'))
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

it('says how much text each piece held', () => {
  const chunks = [{ units: 16, text: 'a'.repeat(60) }, { units: 4, text: 'b'.repeat(16) }]
  expect(describePieces(chunks)).toContain('held 3.8 characters on average')
})

it('shows a padded count as a low number', () => {
  expect(describePieces([{ units: 32, text: 'a'.repeat(60) }])).toContain('held 1.9 characters on average')
})

it('counts an accented letter or an emoji once', () => {
  expect(describePieces([{ units: 2, text: '\u1eb9\u0300🙂' }])).toContain('held 1.0 characters')
})

it('says nothing when no pieces arrived', () => {
  expect(describePieces([])).toBeNull()
})
