import { readFileSync } from 'node:fs'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { expect, it } from 'vitest'
import { fingerprint } from './fingerprint.js'
import { signPiece } from './piece-signature.js'
import { checkProof, isProof, parseProof, serializeProof, type OverchargeProof } from './proof.js'
import { UNIT_DEFINITION } from './terms.js'

const seller = Keypair.random()
const channelId = StrKey.encodeContract(Buffer.alloc(32, 7))
const TEXT = 'thank you!'

/** What a buyer holds after a seller bills `units` for the text. */
function proofFor(units: number, { text = TEXT, signer = seller, unitDefinition = UNIT_DEFINITION } = {}): OverchargeProof {
  const piece = { seq: 2, units, textSha256: fingerprint(text), priceBase: BigInt(units * 25), cumulativeBase: 30_000n }
  return {
    kind: 'sachet-overcharge-proof',
    schemaVersion: 1,
    seller: signer.publicKey(),
    channelId,
    unitDefinition,
    piece,
    text,
    sellerSignatureHex: signPiece(signer, channelId, unitDefinition, piece),
  }
}
/** Stellar says this channel pays the seller. */
const readSeller = async () => seller.publicKey()
const problems = async (proof: OverchargeProof, read: () => Promise<string | null> = readSeller) =>
  (await checkProof(proof, read)).checks.flatMap((check) => check.problems)

it('proves that a seller billed 12 characters for 10', async () => {
  const report = await checkProof(proofFor(12), readSeller)
  expect(report).toMatchObject({ isProven: true, billed: 12, received: 10 })
  expect(report.checks.flatMap((check) => check.problems)).toEqual([])
  expect(report.checks).toHaveLength(4)
})

it('proves a difference of one, in any language', async () => {
  // Eight characters: five letters, a space, an emoji and a mark.
  expect((await checkProof(proofFor(8, { text: 'ありがとう 🙂!' }), readSeller)).isProven).toBe(false)
  expect((await checkProof(proofFor(9, { text: 'ありがとう 🙂!' }), readSeller)).isProven).toBe(true)
})

it.each([
  ['the text was changed', { ...proofFor(12), text: 'thank you' }, 'not the text'],
  ['the count was changed', { ...proofFor(10), piece: { ...proofFor(10).piece, units: 12 } }, 'did not sign'],
  ['the signature is from another piece', { ...proofFor(12), sellerSignatureHex: proofFor(13).sellerSignatureHex }, 'did not sign'],
  ['the count is right', proofFor(10), 'The count is right'],
  ['the seller billed too few', proofFor(8), 'fewer'],
  ['the unit cannot be counted', proofFor(12, { unitDefinition: 'one word' }), 'cannot be counted'],
])('proves nothing when %s', async (_name, proof, problem) => {
  expect((await checkProof(proof, readSeller)).isProven).toBe(false)
  expect(await problems(proof)).toEqual(expect.arrayContaining([expect.stringContaining(problem)]))
})

it('refuses a proof a buyer made up with their own key', async () => {
  const invented = proofFor(12, { signer: Keypair.random() })
  expect((await checkProof(invented, readSeller)).isProven).toBe(false)
  expect(await problems(invented)).toEqual([expect.stringContaining(seller.publicKey())])
  // Naming the real seller does not help, because the signature is not the seller's.
  expect(await problems({ ...invented, seller: seller.publicKey() })).toEqual([expect.stringContaining('did not sign')])
})

it('proves nothing about a channel Stellar does not know', async () => {
  expect(await problems(proofFor(12), async () => null)).toEqual([expect.stringContaining('No such channel')])
})

it('survives being saved as a file, and refuses files it does not know', () => {
  const proof = { ...proofFor(12), closedTx: '22'.repeat(32) }
  expect(parseProof(serializeProof(proof))).toEqual(proof)
  expect(isProof(serializeProof(proof))).toBe(true)
  expect(isProof(readFileSync(new URL('../../../docs/sample-statement.json', import.meta.url), 'utf8'))).toBe(false)
  expect(isProof('hello')).toBe(false)
  expect(() => parseProof(JSON.stringify({ ...JSON.parse(serializeProof(proof)), extra: 1 }))).toThrow()
})
