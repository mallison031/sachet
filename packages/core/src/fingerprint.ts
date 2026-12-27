import { hash } from '@stellar/stellar-sdk'

/** SHA-256 of a piece's text, in hex. Bills hold this in place of the text. */
export function fingerprint(text: string): string {
  return Buffer.from(hash(Buffer.from(text, 'utf8'))).toString('hex')
}
