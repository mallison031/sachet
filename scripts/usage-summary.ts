import { verifyStatement, type CloseReader, type Statement } from '@sachet/core'

/** Totals over many bills. Only bills that pass every check are added up. */
export interface UsageSummary {
  sessions: number
  units: Record<string, number>
  paidBase: bigint
  refundedBase: bigint
  /** Files that repeat a session already counted. */
  repeated: string[]
  /** Files that failed a check, with the reasons. */
  rejected: { file: string; reasons: string[] }[]
}

/** Checks each bill against the chain and adds up the ones that pass. */
export async function summarizeUsage(bills: { file: string; bill: Statement }[], readClose: CloseReader): Promise<UsageSummary> {
  const summary: UsageSummary = { sessions: 0, units: {}, paidBase: 0n, refundedBase: 0n, repeated: [], rejected: [] }
  const counted = new Set<string>()
  for (const { file, bill } of bills) {
    const { ok, checks } = await verifyStatement(bill, readClose)
    if (!ok) {
      summary.rejected.push({ file, reasons: checks.filter(({ problems }) => problems.length > 0).map(({ name }) => name) })
      continue
    }
    if (counted.has(bill.close.txHash)) {
      summary.repeated.push(file)
      continue
    }
    counted.add(bill.close.txHash)
    const { unitDefinition } = bill.session.priceList
    summary.sessions++
    summary.units[unitDefinition] = (summary.units[unitDefinition] ?? 0) + bill.totals.units
    summary.paidBase += bill.totals.paidBase
    summary.refundedBase += bill.totals.refundedBase
  }
  return summary
}
