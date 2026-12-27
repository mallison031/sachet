import { readCloseFromHorizon } from '@sachet/cli/horizon'
import { formatTokens, hasNotes, verifyStatement, type Statement, type VerificationReport } from '@sachet/core'
import { useRef, useState, type ChangeEvent } from 'react'
import { doublePrices, readBill } from './bill.js'
import { Checks } from './Checks.js'
import { Replay } from './Replay.js'

function verdict(report: VerificationReport): string {
  if (!report.ok) return 'Do not trust this bill'
  return hasNotes(report) ? 'The payments match Stellar’s records, but the prices are not proven' : 'This bill matches Stellar’s records'
}

interface Result {
  title: string
  bill: Statement
  report: VerificationReport
}

/** Checks any bill against Stellar. Needs no session, wallet or gateway. The public page has nowhere to go back to. */
export function BillCheck({ onBack }: { onBack?: () => void }) {
  const [result, setResult] = useState<Result | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const check = async (title: string, read: () => Promise<Statement>) => {
    setResult(null)
    setFailure(null)
    setBusy(true)
    try {
      const bill = await read()
      setResult({ title, bill, report: await verifyStatement(bill, readCloseFromHorizon) })
    } catch (error) {
      // A TypeError is how browsers report a failed connection.
      setFailure(error instanceof TypeError ? 'Could not reach Stellar. Check your internet and try again.' : error instanceof Error ? error.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const sample = async () => readBill((await import('../../../docs/sample-statement.json?raw')).default)
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0]
    // Lets the same file be chosen again after it changes.
    event.target.value = ''
    if (chosen) void check(chosen.name, async () => readBill(await chosen.text()))
  }

  return (
    <main className="receipt">
      <h1>Check a bill</h1>
      <p>Anyone can check a Sachet bill. Your browser recalculates every price, checks the buyer’s signature on the price list and on every payment, and compares the total with Stellar’s own record. It does not ask the seller.</p>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void check('A real bill', sample)}>Check a real bill</button>
        <button type="button" disabled={busy} onClick={() => void check('The same bill with every price doubled', async () => doublePrices(await sample()))}>Check a forged bill</button>
        <button type="button" className="quiet" disabled={busy} onClick={() => file.current?.click()}>Choose your own file</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={choose} />
      </div>
      <div role="status">
        {busy && <p>Checking the bill against Stellar</p>}
        {failure && <p className="notice">{failure}</p>}
        {result && (
          <section>
            <h2>{verdict(result.report)}</h2>
            <p>{result.title}. It says {formatTokens(result.bill.totals.paidBase)} XLM was paid and {formatTokens(result.bill.totals.refundedBase)} XLM came back.</p>
            <Checks checks={result.report.checks} />
          </section>
        )}
      </div>
      <Replay />
      <p>The real bill is from a test on 27 December 2026, for one short answer of 231 characters. A bill does not contain the answer, so only the buyer’s own app can count it. A check cannot prove which model answered.</p>
      {onBack ? (
        <button type="button" className="quiet" onClick={onBack}>Back</button>
      ) : (
        <p>Sachet is pay-as-you-go AI chat on Stellar’s test network. <a href="https://github.com/mallison031/sachet">See the code and how to run it</a></p>
      )}
    </main>
  )
}
