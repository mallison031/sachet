import { fingerprint } from './fingerprint.js'
import { countCharacters, UNIT_DEFINITION } from './terms.js'
import type { Statement } from './types.js'
import type { Check } from './verify.js'

/** A piece of an answer as the buyer got it. */
export interface ReceivedChunk {
  seq: number
  units: number
  text: string
  priceBase: bigint
  /** The seller's signature that came with the piece. Pieces sold before 28 Dec 2026 have none. */
  sellerSignatureHex?: string | undefined
}

/**
 * Compares a statement with the buyer's own record of what arrived.
 * Only the buyer can run this, because statements do not contain the text.
 * Older bills use another unit, which cannot be counted from the text.
 */
export function checkReceived(statement: Statement, received: ReceivedChunk[]): Check {
  const billed = new Set(statement.chunks.map(({ seq }) => seq))
  const got = new Map(received.map((chunk) => [chunk.seq, chunk]))
  const isCountable = statement.session.priceList.unitDefinition === UNIT_DEFINITION
  const problems = statement.chunks.flatMap(({ seq, units, priceBase, textSha256, sellerSignatureHex }) => {
    const chunk = got.get(seq)
    if (!chunk) return [`Piece ${seq} was paid for but never arrived`]
    const found: string[] = []
    if (chunk.units !== units) found.push(`Piece ${seq} is billed as ${units} units, ${chunk.units} arrived`)
    if (chunk.priceBase !== priceBase) found.push(`Piece ${seq} is billed at ${priceBase}, the price was ${chunk.priceBase}`)
    const characters = countCharacters(chunk.text)
    if (isCountable && units !== characters) found.push(`Piece ${seq} is billed as ${units} characters, but holds ${characters}`)
    if (chunk.sellerSignatureHex && chunk.sellerSignatureHex !== sellerSignatureHex) found.push(`Piece ${seq} lost the seller’s signature`)
    if (fingerprint(chunk.text) !== textSha256) found.push(`Piece ${seq} is billed for different text`)
    return found
  })
  for (const { seq } of received) {
    if (!billed.has(seq)) problems.push(`Piece ${seq} arrived but is not on the bill`)
  }
  return { name: 'The bill lists exactly what arrived', problems }
}
