const UNITS_PER_PRICE = 1000n

/**
 * Most units, which are characters, one payment may cover. The buyer's own limit, so a gateway cannot
 * take a whole deposit at once by calling it one chunk.
 */
export const MAX_CHUNK_UNITS = 64

/** Result of checking a voucher amount against what the buyer owes. */
export type VoucherCheck =
  | { ok: true }
  | { ok: false; code: 'too_low' | 'replayed' | 'too_high'; expectedBase: bigint }

/**
 * Price of one chunk in base units: units x price per 1,000 units / 1,000,
 * rounded up.
 */
export function chunkPrice(units: number, pricePer1kUnitsBase: bigint): bigint {
  if (!Number.isSafeInteger(units) || units < 0) {
    throw new RangeError('units must be a non-negative whole number')
  }
  if (pricePer1kUnitsBase < 0n) throw new RangeError('price must not be negative')
  return (BigInt(units) * pricePer1kUnitsBase + UNITS_PER_PRICE - 1n) / UNITS_PER_PRICE
}

/** What a session costs. A missing opening charge means none. */
export interface Prices {
  pricePer1kUnitsBase: bigint
  openingFeeBase?: bigint | undefined
}

/** Price of one payment. The first one in a session also carries the opening charge. */
export function paymentPrice(isFirst: boolean, units: number, prices: Prices): bigint {
  const openingFeeBase = prices.openingFeeBase ?? 0n
  if (openingFeeBase < 0n) throw new RangeError('opening charge must not be negative')
  return chunkPrice(units, prices.pricePer1kUnitsBase) + (isFirst ? openingFeeBase : 0n)
}

/** Smallest useful deposit: it covers one full chunk and the opening charge. */
export function minimumDeposit(chunkUnits: number, prices: Prices): bigint {
  return paymentPrice(true, chunkUnits, prices)
}

/** Accepts a voucher only when it equals the previous total plus the chunk price. */
export function checkVoucherAmount(
  amountBase: bigint,
  previousBase: bigint,
  priceBase: bigint,
): VoucherCheck {
  const expectedBase = previousBase + priceBase
  if (amountBase === expectedBase) return { ok: true }
  if (amountBase > expectedBase) return { ok: false, code: 'too_high', expectedBase }
  return { ok: false, code: amountBase === previousBase ? 'replayed' : 'too_low', expectedBase }
}

/** Splits a deposit into the recipient's payment and the funder's refund. */
export function splitDeposit(
  depositBase: bigint,
  paidBase: bigint,
): { paidBase: bigint; refundedBase: bigint } {
  if (paidBase < 0n || paidBase > depositBase) {
    throw new RangeError('paid amount must be between zero and the deposit')
  }
  return { paidBase, refundedBase: depositBase - paidBase }
}
