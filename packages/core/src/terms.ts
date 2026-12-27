import { Keypair, Networks, StrKey } from '@stellar/stellar-sdk'
import type { StatementSession } from './types.js'

const VERSION = 'sachet-terms-v1'

/** What one billable unit is. Buyer and gateway sign the same words. */
export const UNIT_DEFINITION = 'one character (Unicode code point) of the answer'

/**
 * Counts billable units in a text. Buyer and gateway both use this, so neither has to trust the other's count.
 * An emoji or an accented letter can be more than one code point, but every device counts the same number.
 */
export function countCharacters(text: string): number {
  return [...text].length
}

/** What the buyer agrees to when a session opens. */
export type Terms = Pick<StatementSession, 'channelId' | 'openedTx' | 'chunkUnits' | 'priceList'>

/**
 * Builds the bytes a buyer signs to agree to a price list. They are JSON text, while a
 * voucher is a binary map, so this signature can never be used as a payment.
 */
export function termsBytes({ channelId, openedTx, chunkUnits, priceList }: Terms): Buffer {
  const { model, pricePer1kUnitsBase, openingFeeBase = 0n, unitDefinition } = priceList
  const fields = [VERSION, Networks.TESTNET, channelId, openedTx, model, `${pricePer1kUnitsBase}`, `${openingFeeBase}`, chunkUnits, unitDefinition]
  return Buffer.from(JSON.stringify(fields), 'utf8')
}

/** Checks that the session's own key signed these terms. */
export function isTermsSignatureValid(terms: Terms, commitmentPubkey: string, signatureHex: string): boolean {
  try {
    const key = Keypair.fromPublicKey(StrKey.encodeEd25519PublicKey(Buffer.from(commitmentPubkey, 'hex')))
    return key.verify(termsBytes(terms), Buffer.from(signatureHex, 'hex'))
  } catch {
    return false
  }
}
