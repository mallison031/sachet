import { parseStatement, splitDeposit, type Statement } from '@sachet/core'

/** Reads a bill file, or throws words that are safe to show. */
export function readBill(text: string): Statement {
  try {
    return parseStatement(text)
  } catch {
    throw new Error('This file is not a Sachet bill. Choose the sachet-statement.json you downloaded.')
  }
}

/**
 * Forges a bill the way a dishonest seller would: every price is doubled and all the
 * sums still add up. Only the buyer's signatures and Stellar's record give it away.
 */
export function doublePrices(bill: Statement): Statement {
  const { session, chunks, vouchers, totals } = bill
  const { priceList } = session
  const openingFee = priceList.openingFeeBase
  return {
    ...bill,
    session: {
      ...session,
      priceList: {
        ...priceList,
        pricePer1kUnitsBase: priceList.pricePer1kUnitsBase * 2n,
        ...(openingFee === undefined ? {} : { openingFeeBase: openingFee * 2n }),
      },
    },
    chunks: chunks.map((chunk) => ({ ...chunk, priceBase: chunk.priceBase * 2n, cumulativeBase: chunk.cumulativeBase * 2n })),
    vouchers: vouchers.map((voucher) => ({ ...voucher, cumulativeBase: voucher.cumulativeBase * 2n })),
    totals: { ...totals, ...splitDeposit(session.depositBase, totals.paidBase * 2n) },
  }
}
