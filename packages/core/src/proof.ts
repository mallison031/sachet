import { z } from 'zod'
import { account, baseUnits, contract, count, hex } from './fields.js'
import { fingerprint } from './fingerprint.js'
import { isPieceSignatureValid } from './piece-signature.js'
import { countCharacters, UNIT_DEFINITION } from './terms.js'
import type { Check } from './verify.js'

const KIND = 'sachet-overcharge-proof'

const proofSchema = z.strictObject({
  kind: z.literal(KIND),
  schemaVersion: z.literal(1),
  /** The account that signed the claim, and that the channel pays. */
  seller: account,
  channelId: contract,
  unitDefinition: z.string().min(1),
  piece: z.strictObject({ seq: count, units: count, textSha256: hex(32), priceBase: baseUnits, cumulativeBase: baseUnits }),
  /** The text of this one piece. */
  text: z.string(),
  sellerSignatureHex: hex(64),
  /** The transaction that closed the channel, once there is one. It still names the seller when the channel is too old to read. */
  closedTx: hex(32).optional(),
})

/** One piece a seller billed for more characters than it sent, with the seller's own signature on the claim. */
export type OverchargeProof = z.infer<typeof proofSchema>

/** Finds the account a channel pays. Returns null when Stellar does not know the channel. */
export type SellerReader = (proof: Pick<OverchargeProof, 'channelId' | 'closedTx'>) => Promise<string | null>

/** A piece as the buyer got it, with the price the buyer paid for it. */
export interface ClaimedPiece {
  seq: number
  units: number
  text: string
  priceBase: bigint
  /** The buyer's running total, with this piece. */
  paidBase: bigint
  sellerSignatureHex?: string | undefined
}

/**
 * Turns a piece into the seller's own claim about it, which the buyer can keep and show to others.
 * Returns null unless this account signed exactly this piece. It is only proof of overcharging when
 * the text holds fewer characters than `units`.
 */
export function claimFrom(seller: string, channelId: string, unitDefinition: string, piece: ClaimedPiece): OverchargeProof | null {
  const { seq, units, text, priceBase, paidBase, sellerSignatureHex } = piece
  const line = { seq, units, textSha256: fingerprint(text), priceBase, cumulativeBase: paidBase }
  if (!sellerSignatureHex || !isPieceSignatureValid(seller, channelId, unitDefinition, line, sellerSignatureHex)) return null
  return { kind: KIND, schemaVersion: 1, seller, channelId, unitDefinition, piece: line, text, sellerSignatureHex }
}

/** Outcome of checking a proof. */
export interface ProofReport {
  /** True only when every check passed. */
  isProven: boolean
  billed: number
  received: number
  checks: Check[]
}

/** Tells a proof file from a bill. */
export function isProof(json: string): boolean {
  try {
    return (JSON.parse(json) as { kind?: unknown } | null)?.kind === KIND
  } catch {
    return false
  }
}

/** Writes a proof as JSON, with base units as decimal strings. */
export function serializeProof(proof: OverchargeProof): string {
  return `${JSON.stringify(proof, (_key, value: unknown) => (typeof value === 'bigint' ? `${value}` : value), 2)}\n`
}

/** Reads proof JSON. Throws when it is not valid JSON or does not fit the schema. */
export function parseProof(json: string): OverchargeProof {
  return proofSchema.parse(JSON.parse(json))
}

/**
 * Checks that a seller billed more characters than it sent. Trusts neither side: the seller's
 * signature covers the count and the text, and Stellar says who the channel pays.
 * Throws only when the reader fails, because then nothing was shown either way.
 */
export async function checkProof(proof: OverchargeProof, readSeller: SellerReader): Promise<ProofReport> {
  const { seller, channelId, unitDefinition, piece, text, sellerSignatureHex } = proof
  const received = countCharacters(text)
  const isSigned = isPieceSignatureValid(seller, channelId, unitDefinition, piece, sellerSignatureHex)
  const paid = await readSeller(proof)
  const checks: Check[] = [
    { name: 'The seller signed this claim', problems: isSigned ? [] : ['This account did not sign this piece with this count'] },
    { name: 'This is the text the seller signed for', problems: fingerprint(text) === piece.textSha256 ? [] : ['This is not the text the seller signed for'] },
    { name: 'The seller billed more characters than it sent', problems: checkCount(unitDefinition, piece.units, received) },
    { name: 'Stellar says the channel pays this account', problems: checkSeller(seller, paid) },
  ]
  return { isProven: checks.every(({ problems }) => problems.length === 0), billed: piece.units, received, checks }
}

function checkCount(unitDefinition: string, billed: number, received: number): string[] {
  if (unitDefinition !== UNIT_DEFINITION) return [`Its unit, "${unitDefinition}", cannot be counted from the text`]
  if (billed === received) return [`The count is right. The piece holds ${received} characters`]
  return billed < received ? [`It billed ${billed} characters, fewer than the ${received} it sent`] : []
}

function checkSeller(seller: string, paid: string | null): string[] {
  if (paid === null) return ['No such channel was found on Stellar']
  return paid === seller ? [] : [`The channel pays another account, ${paid}`]
}
