import { StrKey } from '@stellar/stellar-sdk'
import { z } from 'zod'

/** Base units travel as decimal strings because JSON cannot hold a bigint. */
export const baseUnits = z
  .string()
  .max(39)
  .regex(/^(0|[1-9]\d*)$/, 'must be a whole number of base units')
  .transform(BigInt)
/** Lowercase hex of a fixed length. */
export const hex = (bytes: number) =>
  z.string().regex(new RegExp(`^[0-9a-f]{${bytes * 2}}$`), `must be ${bytes} bytes of lowercase hex`)
/** A Stellar account. */
export const account = z.string().refine((value) => StrKey.isValidEd25519PublicKey(value), 'must be a G... address')
/** A Stellar contract, such as a channel or a token. */
export const contract = z.string().refine((value) => StrKey.isValidContract(value), 'must be a C... address')
/** A whole number above zero. */
export const count = z.number().int().positive()
