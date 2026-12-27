/**
 * Adds up the bills in a folder, after checking each one against Stellar.
 * A bill shows that a session took place. It does not show who used it.
 *
 *   pnpm usage <folder of bill files>
 */
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readCloseFromHorizon } from '@sachet/cli/horizon'
import { formatTokens, parseStatement, type Statement } from '@sachet/core'
import { summarizeUsage } from './usage-summary.js'

const folder = process.argv[2]
if (!folder) {
  console.error('Usage: pnpm usage <folder of bill files>')
  process.exit(1)
}
const bills: { file: string; bill: Statement }[] = []
const unreadable: string[] = []
for (const file of (await readdir(folder)).filter((name) => name.endsWith('.json')).sort()) {
  try {
    bills.push({ file, bill: parseStatement(await readFile(join(folder, file), 'utf8')) })
  } catch {
    unreadable.push(file)
  }
}
const { sessions, units, paidBase, refundedBase, repeated, rejected } = await summarizeUsage(bills, readCloseFromHorizon)
console.log(`Sessions that passed every check: ${sessions}`)
for (const [unit, amount] of Object.entries(units)) console.log(`Sold: ${amount} x ${unit}`)
console.log(`Paid: ${formatTokens(paidBase)} test XLM`)
console.log(`Returned: ${formatTokens(refundedBase)} test XLM`)
console.log(`Bills refused: ${rejected.length}`)
for (const { file, reasons } of rejected) console.log(`  ${file}: ${reasons.join('; ')}`)
if (repeated.length > 0) console.log(`Same session twice, counted once: ${repeated.join(', ')}`)
if (unreadable.length > 0) console.log(`Not a bill: ${unreadable.join(', ')}`)
