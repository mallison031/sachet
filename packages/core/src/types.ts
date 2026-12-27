import { z } from 'zod'
import { account, baseUnits, contract, count, hex } from './fields.js'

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
  /** The seller's signature on this line, by the account that gets paid. Bills from before 28 Dec 2026 have none. */
  sellerSignatureHex: hex(64).optional(),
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
