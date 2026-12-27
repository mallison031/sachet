import { hash } from '@stellar/stellar-sdk'
import type { Statement } from './types.js'
import type { Check } from './verify.js'

/** A piece of an answer as the buyer got it. */
export interface ReceivedChunk {
  seq: number
  units: number
  text: string
  priceBase: bigint
}

/**
 * Compares a statement with the buyer's own record of what arrived.
 * Only the buyer can run this, because statements do not contain the text.
 */
export function checkReceived(statement: Statement, received: ReceivedChunk[]): Check {
  const billed = new Set(statement.chunks.map(({ seq }) => seq))
  const got = new Map(received.map((chunk) => [chunk.seq, chunk]))
  const problems = statement.chunks.flatMap(({ seq, units, priceBase, textSha256 }) => {
    const chunk = got.get(seq)
    if (!chunk) return [`Piece ${seq} was paid for but never arrived`]
    const found: string[] = []
    if (chunk.units !== units) found.push(`Piece ${seq} is billed as ${units} units, ${chunk.units} arrived`)
    if (chunk.priceBase !== priceBase) found.push(`Piece ${seq} is billed at ${priceBase}, the price was ${chunk.priceBase}`)
    if (sha256(chunk.text) !== textSha256) found.push(`Piece ${seq} is billed for different text`)
    return found
  })
  for (const { seq } of received) {
    if (!billed.has(seq)) problems.push(`Piece ${seq} arrived but is not on the bill`)
  }
  return { name: 'The bill lists exactly what arrived', problems }
}

/**
 * Says how much text each paid piece held, so a buyer can notice a padded count.
 * It is a fact to judge, not a check: a low number has honest causes, such as other languages. Null when nothing arrived.
 */
export function describePieces(received: Pick<ReceivedChunk, 'units' | 'text'>[]): string | null {
  const units = received.reduce((sum, chunk) => sum + chunk.units, 0)
  if (units === 0) return null
  const segments = new Intl.Segmenter()
  const characters = received.reduce((sum, { text }) => sum + [...segments.segment(text)].length, 0)
  return `Each piece you paid for held ${(characters / units).toFixed(1)} characters on average. In our own test chat, mostly in English, it was 3.8. A much lower number can mean the seller cut the text too small, though some languages and tables are lower too.`
}

function sha256(text: string): string {
  return Buffer.from(hash(Buffer.from(text, 'utf8'))).toString('hex')
}
