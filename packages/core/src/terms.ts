import { Keypair, Networks, StrKey } from '@stellar/stellar-sdk'
import type { StatementSession } from './types.js'

const VERSION = 'sachet-terms-v1'

/** What one billable unit is. Buyer and gateway sign the same words. */
export const UNIT_DEFINITION = 'one streamed piece of text from the model'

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
