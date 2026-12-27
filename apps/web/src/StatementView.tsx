import type { GatewayInfo } from '@sachet/cli/client'
import { patiently, readCloseFromHorizon } from '@sachet/cli/horizon'
import {
  checkReceived,
  countCharacters,
  hasNotes,
  renderStatementHtml,
  serializeStatement,
  UNIT_DEFINITION,
  verifyStatement,
  type VerificationReport,
} from '@sachet/core'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Checks } from './Checks.js'
import { Money } from './Money.js'
import { explain, payerAddress, payerName, type Saved } from './session.js'
import { shortAddress } from './wallet.js'

const EXPLORER = 'https://stellar.expert/explorer/testnet/tx/'

interface Props {
  saved: Saved
  naira: GatewayInfo['naira']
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

  const chunks = useMemo(() => saved.turns.flatMap((turn) => (turn.role === 'assistant' ? turn.chunks : [])), [saved.turns])
  const received = useMemo(() => statement && checkReceived(statement, chunks), [statement, chunks])
  const characters = useMemo(() => chunks.reduce((sum, { text }) => sum + countCharacters(text), 0), [chunks])
  const isCounted = statement?.session.priceList.unitDefinition === UNIT_DEFINITION && received?.problems.length === 0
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
      : !arrived
        ? 'This bill does not match what you received'
        : hasNotes(report)
          ? 'The payments match Stellar’s records and what you received, but the bill has no signed price list'
          : 'This bill matches Stellar’s records and what you received'

  return (
    <main className="receipt">
      <h1>{statement ? 'Your change is back' : 'Session closed'}</h1>
      {statement ? (
        <>
          <dl>
            <div><dt>You paid</dt><dd><Money amount={statement.totals.paidBase} naira={naira} /></dd></div>
            <div><dt>You got back</dt><dd><Money amount={statement.totals.refundedBase} naira={naira} /></dd></div>
          </dl>

          <section>
            <h2>{verdict}</h2>
            {report && received && (
              <Checks checks={[...report.checks, received, change]} />
            )}
            {failure && (
              <p className="notice" role="alert">
                {failure} <button type="button" className="quiet" onClick={check}>Check again</button>
              </p>
            )}
            {isCounted && <p>We counted the {characters.toLocaleString('en')} characters you received. They match the bill.</p>}
            <p>The check ran in your browser, not on the seller’s server. It covers prices, payments, signatures and the text you received. It cannot prove which model answered.</p>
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
