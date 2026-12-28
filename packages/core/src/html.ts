import { formatTokens } from './money.js'
import type { Statement } from './types.js'

const STYLE = `
  body { font: 16px/1.5 system-ui, sans-serif; color: #0b1b5c; max-width: 52rem; margin: 3rem auto; padding: 0 1.25rem }
  h1 { font-size: 1.75rem; margin: 0 }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: .35rem 1.5rem; margin: 2rem 0 }
  dt { font-weight: 600 } dd { margin: 0; overflow-wrap: anywhere }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums }
  th, td { text-align: right; padding: .35rem 0; border-bottom: 1px solid #c4d3ea }
  th:first-child, td:first-child { text-align: left }
`

/** Renders a statement as a standalone page for reading and printing. */
export function renderStatementHtml(statement: Statement): string {
  const { session, chunks, totals, close } = statement
  const facts: [string, string][] = [
    ['Paid', `${formatTokens(totals.paidBase)} tokens`],
    ['Returned to you', `${formatTokens(totals.refundedBase)} tokens`],
    ['Deposit', `${formatTokens(session.depositBase)} tokens`],
    ['Model', session.priceList.model],
    ['Price per 1,000 units', `${formatTokens(session.priceList.pricePer1kUnitsBase)} tokens`],
    ...(session.priceList.openingFeeBase
      ? [['Opening charge, in the first payment', `${formatTokens(session.priceList.openingFeeBase)} tokens`] as [string, string]]
      : []),
    ['One unit', session.priceList.unitDefinition],
    ['Units', String(totals.units)],
    ['Token contract', session.asset],
    ['Channel', session.channelId],
    ['Opened in', session.openedTx],
    ['Closed in', close.txHash],
    ['Date, as the seller wrote it', statement.generatedAt],
  ]
  const rows = chunks.map(
    ({ seq, units, priceBase, cumulativeBase }) =>
      `<tr><td>${seq}</td><td>${units}</td><td>${formatTokens(priceBase)}</td><td>${formatTokens(cumulativeBase)}</td></tr>`,
  )
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sachet statement</title>
<style>${STYLE}</style>
<h1>Sachet statement</h1>
<p>Stellar testnet. This page is for reading. To check it against the chain, use the JSON statement.</p>
<dl>${facts.map(([name, value]) => `<dt>${name}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>
<table>
<thead><tr><th>Payment</th><th>Units</th><th>Price</th><th>Total so far</th></tr></thead>
<tbody>${rows.join('')}</tbody>
</table>
</html>
`
}

function escapeHtml(text: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
  return text.replace(/[&<>"]/g, (character) => entities[character] ?? character)
}
