import { patiently, readCloseFromHorizon } from '@sachet/cli/horizon'
import {
  checkReceived,
  formatNaira,
  formatTokens,
  renderStatementHtml,
  serializeStatement,
  verifyStatement,
  type VerificationReport,
} from '@sachet/core'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { explain, payerAddress, payerName, type Saved } from './session.js'
import { shortAddress } from './wallet.js'

const EXPLORER = 'https://stellar.expert/explorer/testnet/tx/'

interface Props {
  saved: Saved
  naira: { perToken: string; asOf: string } | null
  onRestart: () => void
}

/** Last screen: what was paid, what came back, and a live check against the chain. */
export function StatementView({ saved, naira, onRestart }: Props) {
  const statement = saved.closed?.statement ?? null
  const txHash = saved.closed?.txHash ?? null
  const [report, setReport] = useState<VerificationReport | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  const check = useCallback(() => {
    if (!statement) return
    setFailure(null)
    verifyStatement(statement, patiently(readCloseFromHorizon)).then(setReport, (error: unknown) => setFailure(explain(error)))
  }, [statement])
  useEffect(check, [check])

  const received = useMemo(
    () => statement && checkReceived(statement, saved.turns.flatMap((turn) => (turn.role === 'assistant' ? turn.chunks : []))),
    [statement, saved.turns],
  )
  const payer = payerAddress(saved)
  const change = {
    name: `The change went to ${payerName(saved)}, ${shortAddress(payer)}`,
    problems: statement && statement.session.funder !== payer ? [`The bill names ${statement.session.funder}`] : [],
  }
  const arrived = received?.problems.length === 0 && change.problems.length === 0
  const verdict = !report
    ? 'Checking the bill against Stellar'
    : !report.ok
      ? 'Do not trust this bill'
      : arrived
        ? 'This bill matches Stellar’s records and what you received'
        : 'This bill does not match what you received'

  const amount = (value: bigint) => (
    <>
      <strong>{formatTokens(value)} XLM</strong>
      {naira && <small>about {formatNaira(value, naira.perToken)}</small>}
    </>
  )

  return (
    <main className="receipt">
      <h1>{statement ? 'Your change is back' : 'Session closed'}</h1>
      {statement ? (
        <>
          <dl>
            <div><dt>You paid</dt><dd>{amount(statement.totals.paidBase)}</dd></div>
            <div><dt>You got back</dt><dd>{amount(statement.totals.refundedBase)}</dd></div>
          </dl>

          <section>
            <h2>{verdict}</h2>
            {report && received && (
              <ul className="checks">
                {[...report.checks, received, change].map(({ name, problems }) => (
                  <li key={name} data-ok={problems.length === 0}>
                    {name}
                    {problems.map((problem) => <small key={problem}>{problem}</small>)}
                  </li>
                ))}
              </ul>
            )}
            {failure && (
              <p className="notice" role="alert">
                {failure} <button type="button" className="quiet" onClick={check}>Check again</button>
              </p>
            )}
            <p>The check ran in your browser, not on the gateway. It covers prices, payments, signatures and the text you received. It cannot prove which model answered or that the text was split into pieces fairly.</p>
          </section>

          <div className="actions">
            <button type="button" onClick={() => download('sachet-statement.json', 'application/json', serializeStatement(statement))}>Download statement</button>
            <button type="button" className="quiet" onClick={() => download('sachet-statement.html', 'text/html', renderStatementHtml(statement))}>Download for printing</button>
          </div>
        </>
      ) : (
        <p>There is no bill for this session. Whatever was left in your deposit went back to {payerName(saved)}, {shortAddress(payer)}.</p>
      )}
      {txHash && <p><a href={`${EXPLORER}${txHash}`} target="_blank" rel="noreferrer">See the closing transaction</a></p>}
      <button type="button" className="quiet" onClick={onRestart}>Start a new session</button>
    </main>
  )
}

function download(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  URL.revokeObjectURL(url)
}
