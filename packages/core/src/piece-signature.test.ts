import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { expect, it } from 'vitest'
import { fingerprint } from './fingerprint.js'
import { isPieceSignatureValid, pieceMessage, signPiece } from './piece-signature.js'
import { UNIT_DEFINITION } from './terms.js'

const seller = Keypair.random()
const channelId = StrKey.encodeContract(Buffer.alloc(32, 7))
const line = { seq: 2, units: 10, textSha256: fingerprint('thank you!'), priceBase: 250n, cumulativeBase: 25_500n }
const signature = signPiece(seller, channelId, UNIT_DEFINITION, line)

it('is valid for the piece and the account that signed it', () => {
  expect(isPieceSignatureValid(seller.publicKey(), channelId, UNIT_DEFINITION, line, signature)).toBe(true)
})

it('uses Stellar’s standard for messages, over words that never change', () => {
  const message = pieceMessage(channelId, UNIT_DEFINITION, line)
  expect(message).toBe(
    `["sachet-piece-v1","Test SDF Network ; September 2015","${channelId}","one character (Unicode code point) of the answer",2,10,"${line.textSha256}","250","25500"]`,
  )
  expect(Keypair.fromPublicKey(seller.publicKey()).verifyMessage(message, Buffer.from(signature, 'hex'))).toBe(true)
})

it('is the same every time, so a seller can sign a bill again after a restart', () => {
  expect(signPiece(seller, channelId, UNIT_DEFINITION, line)).toBe(signature)
})

it.each([
  ['number', { seq: 3 }],
  ['count', { units: 12 }],
  ['text', { textSha256: fingerprint('thank you?') }],
  ['price', { priceBase: 251n }],
  ['total', { cumulativeBase: 25_501n }],
])('is refused for another %s', (_name, change) => {
  expect(isPieceSignatureValid(seller.publicKey(), channelId, UNIT_DEFINITION, { ...line, ...change }, signature)).toBe(false)
})

it('is refused for another account, channel or unit, and for nonsense', () => {
  const valid = (account: string, channel: string, unit: string, hex: string) => isPieceSignatureValid(account, channel, unit, line, hex)
  expect(valid(Keypair.random().publicKey(), channelId, UNIT_DEFINITION, signature)).toBe(false)
  expect(valid(seller.publicKey(), StrKey.encodeContract(Buffer.alloc(32, 9)), UNIT_DEFINITION, signature)).toBe(false)
  expect(valid(seller.publicKey(), channelId, 'one word', signature)).toBe(false)
  expect(valid('not an account', channelId, UNIT_DEFINITION, signature)).toBe(false)
  expect(valid(seller.publicKey(), channelId, UNIT_DEFINITION, 'zz')).toBe(false)
})
