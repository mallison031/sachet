/**
 * A buyer's own check on each piece, before the next payment is signed.
 * This file imports nothing, so any app can copy it and use it as it is.
 */

/** One paid piece, as the seller sent it. */
export interface PieceClaim {
  /** What the seller says it sent, in characters. */
  units: number
  text: string
}

/** Thrown when a seller bills more, or fewer, characters than it sent. */
export class WrongCountError extends Error {
  constructor(
    readonly billed: number,
    readonly received: number,
  ) {
    super(`The seller billed ${billed} characters, but sent ${received}. Do not pay for more.`)
  }
}

/** Counts characters as Unicode code points, so every device gets the same number. */
export function countPiece(text: string): number {
  return [...text].length
}

/**
 * Passes pieces through while the seller's count is right, and stops at the first one that is wrong.
 * Pull the next piece only after paying for the last, and a wrong count costs at most one payment.
 */
export async function* checkedPieces<T extends PieceClaim>(pieces: AsyncIterable<T> | Iterable<T>): AsyncGenerator<T> {
  for await (const piece of pieces) {
    const received = countPiece(piece.text)
    if (piece.units !== received) throw new WrongCountError(piece.units, received)
    yield piece
  }
}
