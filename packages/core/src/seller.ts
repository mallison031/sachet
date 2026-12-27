import type { Keypair } from '@stellar/stellar-sdk'
import { commitmentBytes, isVoucherSignatureValid } from './commitment.js'
import { fingerprint } from './fingerprint.js'
import { signPiece } from './piece-signature.js'
import { paymentPrice } from './pricing.js'
import { buildStatement } from './statement.js'
import type { Chunk, Statement, StatementSession, Voucher } from './types.js'

/** Everything sold in a session so far. Save it after each payment, before the text is sent. */
export interface BillLines {
  chunks: Chunk[]
  vouchers: Voucher[]
}

/** A piece to send to the buyer, ready for JSON. The signature is the buyer's proof of what was billed. */
export interface SignedPiece {
  seq: number
  units: number
  text: string
  /** The buyer's running total, with this piece. */
  paidBase: string
  sellerSignatureHex: string
}

/** A bill that grows with each sale. */
export interface Bill {
  /** What the next piece costs, in base units of the token. */
  price: (units: number) => bigint
  /**
   * Adds a piece that was just paid for, and returns what to send. `signatureHex` is the buyer's
   * signature for the new running total. Throws, and adds nothing, unless it covers exactly this price.
   */
  add: (piece: { units: number; text: string; signatureHex: string }) => SignedPiece
  /** What to save, and to pass back to {@link createBill} after a restart. */
  lines: () => BillLines
  /** Writes the bill once the channel has closed. */
  finish: (closeTxHash: string) => Statement
}

/**
 * Keeps a bill for one payment channel, signed by both sides. For any seller who takes payment
 * through Stellar's one-way channel, not only for AI. `seller` is the key of the account the channel pays.
 */
export function createBill(session: StatementSession, seller: Keypair, saved: BillLines = { chunks: [], vouchers: [] }): Bill {
  if (seller.publicKey() !== session.recipient) throw new Error('The seller’s key does not match the account the channel pays')
  const { channelId, commitmentPubkey, priceList, chunkUnits } = session
  const chunks = [...saved.chunks]
  const vouchers = [...saved.vouchers]

  const price = (units: number) => {
    if (units > chunkUnits) throw new Error(`The buyer agreed to pay for at most ${chunkUnits} units at once`)
    return paymentPrice(chunks.length === 0, units, priceList)
  }
  return {
    price,
    add({ units, text, signatureHex }) {
      const priceBase = price(units)
      const cumulativeBase = (vouchers.at(-1)?.cumulativeBase ?? 0n) + priceBase
      if (!isVoucherSignatureValid(channelId, commitmentPubkey, { cumulativeBase, signatureHex })) {
        throw new Error(`The buyer did not sign for a total of ${cumulativeBase}`)
      }
      const line = { seq: chunks.length + 1, units, textSha256: fingerprint(text), priceBase, cumulativeBase }
      const sellerSignatureHex = signPiece(seller, channelId, priceList.unitDefinition, line)
      chunks.push({ ...line, sellerSignatureHex })
      vouchers.push({ seq: line.seq, cumulativeBase, signatureHex, receivedAt: new Date().toISOString() })
      return { seq: line.seq, units, text, paidBase: `${cumulativeBase}`, sellerSignatureHex }
    },
    lines: () => ({ chunks: [...chunks], vouchers: [...vouchers] }),
    finish(closeTxHash) {
      if (chunks.length === 0) throw new Error('Nothing was sold, so there is no bill')
      return buildStatement({ session, chunks, vouchers, closeTxHash, generatedAt: new Date().toISOString() })
    },
  }
}

/** Signs a payment: the buyer's promise of a running total on a channel. */
export function signPayment(buyer: Keypair, channelId: string, totalBase: bigint): string {
  return Buffer.from(buyer.sign(commitmentBytes(channelId, totalBase))).toString('hex')
}
