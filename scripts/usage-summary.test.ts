import { readFileSync } from 'node:fs'
import { parseStatement, type CloseReader } from '@sachet/core'
import { expect, it } from 'vitest'
import { summarizeUsage } from './usage-summary.js'

const bill = parseStatement(readFileSync(new URL('../docs/sample-statement.json', import.meta.url), 'utf8'))
const { session, vouchers, totals } = bill
/** What Stellar recorded for the sample bill. */
const readClose: CloseReader = async () => ({
  successful: true,
  channelId: session.channelId,
  amountBase: totals.paidBase,
  signatureHex: vouchers.at(-1)?.signatureHex ?? '',
  transfers: [
    { from: session.channelId, to: session.recipient, asset: session.asset, amountBase: totals.paidBase },
    { from: session.channelId, to: session.funder, asset: session.asset, amountBase: totals.refundedBase },
  ],
})

it('counts a session once, and never counts a bill that fails', async () => {
  const forged = { ...bill, totals: { ...totals, paidBase: totals.paidBase * 2n } }
  const summary = await summarizeUsage([
    { file: 'a.json', bill },
    { file: 'copy.json', bill },
    { file: 'forged.json', bill: forged },
  ], readClose)
  expect(summary).toMatchObject({ sessions: 1, paidBase: totals.paidBase, refundedBase: totals.refundedBase, repeated: ['copy.json'] })
  expect(summary.units).toEqual({ [session.priceList.unitDefinition]: totals.units })
  expect(summary.rejected.map(({ file }) => file)).toEqual(['forged.json'])
  expect(summary.rejected[0]?.reasons).toContain('Totals add up')
})
