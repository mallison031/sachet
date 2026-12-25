import { StrKey } from '@stellar/stellar-sdk'
import { z } from 'zod'

/** Base units travel as decimal strings because JSON cannot hold a bigint. */
const baseUnits = z
  .string()
  .max(39)
  .regex(/^(0|[1-9]\d*)$/, 'must be a whole number of base units')
  .transform(BigInt)
const hex = (bytes: number) =>
  z.string().regex(new RegExp(`^[0-9a-f]{${bytes * 2}}$`), `must be ${bytes} bytes of lowercase hex`)
const account = z.string().refine((value) => StrKey.isValidEd25519PublicKey(value), 'must be a G... address')
const contract = z.string().refine((value) => StrKey.isValidContract(value), 'must be a C... address')
const count = z.number().int().positive()

const priceListSchema = z.strictObject({
  model: z.string().min(1),
  pricePer1kUnitsBase: baseUnits,
  /** Added once, to the first payment. Older statements have none. */
  openingFeeBase: baseUnits.optional(),
  unitDefinition: z.string().min(1),
})

const sessionSchema = z.strictObject({
  id: z.string().min(1),
  channelId: contract,
  funder: account,
  recipient: account,
  commitmentPubkey: hex(32),
  /** Token contract the channel holds. */
  asset: contract,
  depositBase: baseUnits,
  priceList: priceListSchema,
  chunkUnits: count,
  openedTx: hex(32),
  /** The buyer's signature over the price list. Bills from before 25 Dec 2026 have none. */
  termsSignatureHex: hex(64).optional(),
  createdAt: z.iso.datetime(),
})

const chunkSchema = z.strictObject({
  seq: count,
  units: count,
  textSha256: hex(32),
  priceBase: baseUnits,
  cumulativeBase: baseUnits,
})

const voucherSchema = z.strictObject({
  seq: count,
  cumulativeBase: baseUnits,
  signatureHex: hex(64),
  receivedAt: z.iso.datetime(),
})

/** Schema for a statement file. Unknown fields are rejected. */
export const statementSchema = z.strictObject({
  schemaVersion: z.literal(1),
  session: sessionSchema,
  chunks: z.array(chunkSchema).min(1),
  vouchers: z.array(voucherSchema).min(1),
  totals: z.strictObject({ units: count, paidBase: baseUnits, refundedBase: baseUnits }),
  close: z.strictObject({ txHash: hex(32) }),
  generatedAt: z.iso.datetime(),
})

/** A finished session's bill, with everything needed to check it. */
export type Statement = z.infer<typeof statementSchema>
/** Session details that appear on a statement. */
export type StatementSession = Statement['session']
/** One delivered piece of text and its price. The text itself is not stored. */
export type Chunk = Statement['chunks'][number]
/** The buyer's signed promise to pay a running total. */
export type Voucher = Statement['vouchers'][number]

/** A token movement made by a closing transaction. */
export interface Transfer {
  from: string
  to: string
  asset: string
  amountBase: bigint
}

/** What the chain says a closing transaction did. */
export interface CloseRecord {
  successful: boolean
  channelId: string
  amountBase: bigint
  signatureHex: string
  transfers: Transfer[]
}

/** Looks up a closing transaction. Returns null when it is not a channel close or is unknown. */
export type CloseReader = (txHash: string) => Promise<CloseRecord | null>
