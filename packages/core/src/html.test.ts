import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { renderStatementHtml } from './html.js'
import { formatNaira, formatTokens } from './money.js'
import { parseStatement } from './statement.js'

it('formats amounts exactly', () => {
  expect([0n, 1n, 1600n, 10_000_000n, 123_456_789n].map(formatTokens)).toEqual([
    '0', '0.0000001', '0.00016', '1', '12.3456789',
  ])
  expect(formatNaira(10_000_000n, '350.5')).toBe('₦350.50')
})

it('renders the real sample statement and escapes text', async () => {
  const path = new URL('../../../docs/sample-statement.json', import.meta.url)
  const statement = parseStatement(await readFile(path, 'utf8'))
  statement.session.priceList.model = '<script>alert(1)</script>'
  const html = renderStatementHtml(statement)
  expect(html).toContain(statement.close.txHash)
  expect(html).toContain('&lt;script&gt;')
  expect(html).not.toContain('<script>')
})
