import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { expect, it } from 'vitest'
import { commitmentBytes, isVoucherSignatureValid } from './commitment.js'
import { countCharacters, isTermsSignatureValid, termsBytes, UNIT_DEFINITION, type Terms } from './terms.js'

const buyer = Keypair.random()
const pubkey = Buffer.from(buyer.rawPublicKey()).toString('hex')
const terms: Terms = {
  channelId: StrKey.encodeContract(Buffer.alloc(32, 1)),
  openedTx: '11'.repeat(32),
  chunkUnits: 16,
  priceList: { model: 'test', pricePer1kUnitsBase: 100_000n, openingFeeBase: 25_000n, unitDefinition: UNIT_DEFINITION },
}
const sign = (value: Terms, key = buyer) => Buffer.from(key.sign(termsBytes(value))).toString('hex')
const { priceList } = terms

it('accepts terms signed by the session key, and no other key', () => {
  expect(isTermsSignatureValid(terms, pubkey, sign(terms))).toBe(true)
  expect(isTermsSignatureValid(terms, pubkey, sign(terms, Keypair.random()))).toBe(false)
  expect(isTermsSignatureValid(terms, pubkey, 'not a signature')).toBe(false)
})

const changes: [string, Terms][] = [
  ['channel', { ...terms, channelId: StrKey.encodeContract(Buffer.alloc(32, 2)) }],
  ['opening transaction', { ...terms, openedTx: '22'.repeat(32) }],
  ['chunk size', { ...terms, chunkUnits: 32 }],
  ['model', { ...terms, priceList: { ...priceList, model: 'better' } }],
  ['price', { ...terms, priceList: { ...priceList, pricePer1kUnitsBase: 50_000n } }],
  ['opening charge', { ...terms, priceList: { ...priceList, openingFeeBase: 0n } }],
  ['meaning of a unit', { ...terms, priceList: { ...priceList, unitDefinition: 'one letter' } }],
]
it.each(changes)('fails when the %s changes', (_name, changed) => {
  expect(isTermsSignatureValid(changed, pubkey, sign(terms))).toBe(false)
})

it('treats a missing opening charge as zero', () => {
  const zero = { ...terms, priceList: { ...priceList, openingFeeBase: 0n } }
  const missing = { ...terms, priceList: { ...priceList, openingFeeBase: undefined } }
  expect(isTermsSignatureValid(missing, pubkey, sign(zero))).toBe(true)
})

it('cannot be used as a payment, and a payment cannot be used as terms', () => {
  const voucher = Buffer.from(buyer.sign(commitmentBytes(terms.channelId, 1n))).toString('hex')
  expect(isVoucherSignatureValid(terms.channelId, pubkey, { cumulativeBase: 1n, signatureHex: sign(terms) })).toBe(false)
  expect(isTermsSignatureValid(terms, pubkey, voucher)).toBe(false)
})

it.each([
  ['', 0],
  ['abc \n', 5],
  ['₦500', 4],
  ['日本語', 3],
  ['🙂', 1],
  // An accent can be a character of its own. Both sides count it the same way.
  ['\u1eb9\u0300', 2],
])('counts the characters in %j', (text, count) => {
  expect(countCharacters(text)).toBe(count)
})
