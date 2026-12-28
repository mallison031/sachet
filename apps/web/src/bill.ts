import { hasNotes, parseProof, parseStatement, splitDeposit, type OverchargeProof, type Statement, type VerificationReport } from '@sachet/core'

/** Reads a bill file, or throws words that are safe to show. */
export function readBill(text: string): Statement {
  try {
    return parseStatement(text)
  } catch {
    throw new Error('This file is not a Sachet bill or proof. Choose the sachet-statement.json or sachet-proof.json you saved.')
  }
}

/** Sums up a checked bill in one line. `andMore` names what else the buyer's own app compared it with. */
export function billVerdict(report: VerificationReport, andMore = ''): string {
  if (!report.ok) return 'Do not trust this bill'
  return hasNotes(report)
    ? `The payments match Stellar’s records${andMore}, but part of this bill is not proven`
    : `This bill matches Stellar’s records${andMore}`
}

/** Reads a proof of overcharging, or throws words that are safe to show. */
export function readProof(text: string): OverchargeProof {
  try {
    return parseProof(text)
  } catch {
    throw new Error('This proof is damaged or was changed by hand, so it cannot be read.')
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
