import type { PieceClaim, Statement } from '@sachet/core'

/** Splits an answer the way its bill says it was sold. */
export function recordedPieces(bill: Statement, answer: string): (PieceClaim & { seq: number; priceBase: bigint; cumulativeBase: bigint })[] {
  const characters = [...answer]
  let start = 0
  return bill.chunks.map(({ seq, units, priceBase, cumulativeBase }) => {
    const text = characters.slice(start, (start += units)).join('')
    return { seq, units, text, priceBase, cumulativeBase }
  })
}

/** A pretend dishonest seller: its second piece holds 10 characters, and it bills 12. */
export const PADDED_PIECES: PieceClaim[] = [
  { units: 10, text: 'Good day, ' },
  { units: 12, text: 'thank you!' },
  { units: 10, text: 'Come again' },
]
