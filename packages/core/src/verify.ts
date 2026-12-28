import { isVoucherSignatureValid } from './commitment.js'
import { isPieceSignatureValid } from './piece-signature.js'
import { checkVoucherAmount, paymentPrice } from './pricing.js'
import { isTermsSignatureValid } from './terms.js'
import type { Chunk, CloseReader, CloseRecord, Statement, Transfer } from './types.js'

/** One line of the verification report. */
export interface Check {
  name: string
  /** Empty when the check passed. */
  problems: string[]
  /** Set when nothing is wrong but something could not be proven. */
  note?: string
}

/** Outcome of verifying a statement. */
export interface VerificationReport {
  ok: boolean
  checks: Check[]
}

/**
 * Recomputes a statement and compares it with the chain.
 * Throws only when the reader fails, because then nothing was proven either way.
 */
export async function verifyStatement(
  statement: Statement,
  readClose: CloseReader,
): Promise<VerificationReport> {
  const checks: Check[] = [
    { name: 'Chunks and vouchers are complete and in order', problems: checkSequence(statement) },
    { name: 'Chunk prices match the price list', problems: checkPrices(statement) },
    checkTerms(statement),
    { name: 'Vouchers match the running total', problems: checkRunningTotal(statement) },
    { name: 'Voucher signatures are valid', problems: checkSignatures(statement) },
    checkSellerSignatures(statement),
    { name: 'Totals add up', problems: checkTotals(statement) },
    {
      name: 'Closing transaction matches the chain',
      problems: checkClose(statement, await readClose(statement.close.txHash)),
    },
  ]
  return { ok: checks.every((check) => check.problems.length === 0), checks }
}

function checkSequence({ chunks, vouchers }: Statement): string[] {
  const inOrder = (items: { seq: number }[]) => items.every((item, index) => item.seq === index + 1)
  const problems: string[] = []
  if (!inOrder(chunks)) problems.push('Chunk numbers have a gap or repeat')
  if (!inOrder(vouchers)) problems.push('Voucher numbers have a gap or repeat')
  if (chunks.length !== vouchers.length) {
    problems.push(`${chunks.length} chunks but ${vouchers.length} vouchers`)
  }
  return problems
}

function checkPrices({ session, chunks }: Statement): string[] {
  return chunks.flatMap((chunk) => {
    const expected = paymentPrice(chunk.seq === 1, chunk.units, session.priceList)
    const problems: string[] = []
    if (chunk.units > session.chunkUnits) {
      problems.push(`Chunk ${chunk.seq} has more than ${session.chunkUnits} units`)
    }
    if (chunk.priceBase !== expected) {
      problems.push(`Chunk ${chunk.seq} costs ${chunk.priceBase}, expected ${expected}`)
    }
    return problems
  })
}

function checkTerms({ session }: Statement): Check {
  const { termsSignatureHex, commitmentPubkey } = session
  if (termsSignatureHex === undefined) {
    return { name: 'No price list signed by the buyer', problems: [], note: 'The prices on this bill are not proven' }
  }
  const isValid = isTermsSignatureValid(session, commitmentPubkey, termsSignatureHex)
  return { name: 'The buyer signed this price list', problems: isValid ? [] : ['The buyer signed a different price list'] }
}

/** Tells whether a bill that passed still leaves something unproven. */
export function hasNotes({ checks }: VerificationReport): boolean {
  return checks.some(({ note }) => note !== undefined)
}

function checkRunningTotal({ chunks, vouchers }: Statement): string[] {
  let previous = 0n
  return chunks.flatMap((chunk, index) => {
    const total = previous + chunk.priceBase
    const voucher = vouchers[index]
    const problems: string[] = []
    if (chunk.cumulativeBase !== total) {
      problems.push(`Chunk ${chunk.seq} total is ${chunk.cumulativeBase}, expected ${total}`)
    }
    if (voucher && !checkVoucherAmount(voucher.cumulativeBase, previous, chunk.priceBase).ok) {
      problems.push(`Voucher ${voucher.seq} is for ${voucher.cumulativeBase}, expected ${total}`)
    }
    previous = total
    return problems
  })
}

function checkSignatures({ session, vouchers }: Statement): string[] {
  return vouchers
    .filter((voucher) => !isVoucherSignatureValid(session.channelId, session.commitmentPubkey, voucher))
    .map((voucher) => `Voucher ${voucher.seq} has a bad signature`)
}

/** A bill with no signed line gets a note, because sellers did not sign until 28 Dec 2026. A bill with some fails. */
function checkSellerSignatures({ session, chunks }: Statement): Check {
  if (chunks.every(({ sellerSignatureHex }) => sellerSignatureHex === undefined)) {
    return { name: 'No signatures from the seller', problems: [], note: 'The seller did not sign this bill' }
  }
  const { channelId, recipient, priceList } = session
  const isSigned = ({ sellerSignatureHex, ...line }: Chunk) =>
    sellerSignatureHex !== undefined && isPieceSignatureValid(recipient, channelId, priceList.unitDefinition, line, sellerSignatureHex)
  return {
    name: 'Seller signatures are valid',
    problems: chunks.filter((chunk) => !isSigned(chunk)).map(({ seq }) => `Piece ${seq} is not signed by the seller`),
  }
}

function checkTotals({ session, chunks, vouchers, totals }: Statement): string[] {
  const units = chunks.reduce((sum, chunk) => sum + chunk.units, 0)
  const highest = vouchers.at(-1)?.cumulativeBase
  const problems: string[] = []
  if (totals.units !== units) problems.push(`Units are ${totals.units}, expected ${units}`)
  if (totals.paidBase !== highest) problems.push(`Paid is ${totals.paidBase}, expected ${highest}`)
  if (totals.paidBase + totals.refundedBase !== session.depositBase) {
    problems.push('Paid plus refunded does not equal the deposit')
  }
  return problems
}

function checkClose({ session, vouchers, totals }: Statement, close: CloseRecord | null): string[] {
  if (!close) return ['No channel close was found for this transaction hash']
  const problems: string[] = []
  if (!close.successful) problems.push('The transaction failed on chain')
  if (close.channelId !== session.channelId) problems.push(`It closed another channel, ${close.channelId}`)
  if (close.amountBase !== totals.paidBase) {
    problems.push(`It closed at ${close.amountBase}, the statement says ${totals.paidBase}`)
  }
  if (close.signatureHex !== vouchers.at(-1)?.signatureHex) {
    problems.push('It used a different signature from the last voucher')
  }
  const move = (to: string, amountBase: bigint): Transfer => ({
    from: session.channelId,
    to,
    asset: session.asset,
    amountBase,
  })
  const expected = [move(session.recipient, totals.paidBase), move(session.funder, totals.refundedBase)]
  const describe = (transfers: Transfer[]) =>
    transfers
      .filter(({ amountBase }) => amountBase > 0n)
      .map(({ from, to, asset, amountBase }) => `${from} ${to} ${asset} ${amountBase}`)
      .join('\n')
  if (describe(close.transfers) !== describe(expected)) {
    problems.push('Token transfers do not match the payment and refund')
  }
  return problems
}
