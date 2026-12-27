import { Keypair, Networks } from '@stellar/stellar-sdk'
import type { Chunk } from './types.js'

/** The format sellers sign their pieces in. Buyers look for it before they deposit. */
export const PIECE_SIGNATURE = 'sachet-piece-v1'

/** What a seller says about one piece it sold. */
export type PieceLine = Pick<Chunk, 'seq' | 'units' | 'textSha256' | 'priceBase' | 'cumulativeBase'>

/**
 * The exact words a seller signs for one piece. They say what one unit is, so the
 * claim can be checked without the rest of the bill.
 */
export function pieceMessage(channelId: string, unitDefinition: string, line: PieceLine): string {
  const { seq, units, textSha256, priceBase, cumulativeBase } = line
  return JSON.stringify([PIECE_SIGNATURE, Networks.TESTNET, channelId, unitDefinition, seq, units, textSha256, `${priceBase}`, `${cumulativeBase}`])
}

/**
 * Signs a piece with the account that gets paid. Uses Stellar's standard for messages, SEP-53,
 * so this signature can never pass for a transaction. The same piece always gets the same signature.
 */
export function signPiece(seller: Keypair, channelId: string, unitDefinition: string, line: PieceLine): string {
  return Buffer.from(seller.signMessage(pieceMessage(channelId, unitDefinition, line))).toString('hex')
}

/** Checks that an account signed exactly this piece. */
export function isPieceSignatureValid(
  account: string,
  channelId: string,
  unitDefinition: string,
  line: PieceLine,
  signatureHex: string,
): boolean {
  try {
    return Keypair.fromPublicKey(account).verifyMessage(pieceMessage(channelId, unitDefinition, line), Buffer.from(signatureHex, 'hex'))
  } catch {
    return false
  }
}
