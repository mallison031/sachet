import { readCloseFromHorizon } from '@sachet/cli/horizon'
import {
  checkProof,
  formatTokens,
  hasNotes,
  isProof,
  verifyStatement,
  type OverchargeProof,
  type ProofReport,
  type Statement,
  type VerificationReport,
} from '@sachet/core'
import { useRef, useState, type ChangeEvent } from 'react'
import { doublePrices, readBill, readProof } from './bill.js'
import { Checks } from './Checks.js'
import { Replay } from './Replay.js'
import { shortAddress } from './short-address.js'

const EXPLORER = 'https://stellar.expert/explorer/testnet'

interface BillResult {
  title: string
  bill: Statement
  report: VerificationReport
}
interface ProofResult {
  proof: OverchargeProof
  report: ProofReport
}

const checkBill = async (title: string, bill: Statement): Promise<BillResult> => ({ title, bill, report: await verifyStatement(bill, readCloseFromHorizon) })
const checkClaim = async (proof: OverchargeProof): Promise<ProofResult> => {
  // Large, and only needed here, so it does not slow down the first visit.
  const { readSeller } = await import('@sachet/cli/testnet')
  return { proof, report: await checkProof(proof, readSeller) }
}

const sampleBill = async () => readBill((await import('../../../docs/sample-statement.json?raw')).default)
const sampleProof = async () => readProof((await import('../../../docs/sample-proof.json?raw')).default)

function verdict(report: VerificationReport): string {
  if (!report.ok) return 'Do not trust this bill'
  return hasNotes(report) ? 'The payments match Stellar’s records, but the prices are not proven' : 'This bill matches Stellar’s records'
}

/** Checks any bill or proof against Stellar. Needs no session, wallet or gateway. The public page has nowhere to go back to. */
export function BillCheck({ onBack }: { onBack?: () => void }) {
  const [result, setResult] = useState<BillResult | ProofResult | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const outcome = useRef<HTMLDivElement>(null)

  const show = async (work: () => Promise<BillResult | ProofResult>) => {
    setResult(null)
    setFailure(null)
    setBusy(true)
    try {
      setResult(await work())
    } catch (error) {
      // A TypeError is how browsers report a failed connection.
      setFailure(error instanceof TypeError ? 'Could not reach Stellar. Check your internet and try again.' : error instanceof Error ? error.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const showSampleProof = () => show(async () => checkClaim(await sampleProof()))
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0]
    // Lets the same file be chosen again after it changes.
    event.target.value = ''
    if (!chosen) return
    void show(async () => {
      const text = await chosen.text()
      return isProof(text) ? checkClaim(readProof(text)) : checkBill(chosen.name, readBill(text))
    })
  }
  const Title = onBack ? 'h1' : 'h2'

  return (
    <main className="receipt" id="check">
      <Title>Check a bill</Title>
      <p>Your browser recalculates every price, checks what the buyer and the seller signed, and compares the total with Stellar’s own record. It does not ask the seller.</p>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void show(async () => checkBill('A real bill', await sampleBill()))}>Check a real bill</button>
        <button type="button" disabled={busy} onClick={() => void show(async () => checkBill('The same bill with every price doubled', doublePrices(await sampleBill())))}>Check a forged bill</button>
        <button type="button" disabled={busy} onClick={() => void showSampleProof()}>Check a proof of overcharging</button>
        <button type="button" className="quiet" disabled={busy} onClick={() => file.current?.click()}>Choose your own file</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={choose} />
      </div>
      <div role="status" ref={outcome}>
        {busy && <p>Checking with Stellar</p>}
        {failure && <p className="notice">{failure}</p>}
        {result && ('bill' in result ? <BillOutcome {...result} /> : <ProofOutcome {...result} />)}
      </div>
      <Replay
        onShowProof={() => {
          outcome.current?.scrollIntoView({ block: 'center' })
          void showSampleProof()
        }}
      />
      <p>The real bill is from a test on 28 December 2026, for one short answer of 199 characters. A bill does not contain the answer, so only the buyer’s own app can count it. The proof is from the day before, from our own test seller, which we made cheat on purpose. No check can prove which model answered.</p>
      {onBack ? (
        <button type="button" className="quiet" onClick={onBack}>Back</button>
      ) : (
        <p>Sachet runs on Stellar’s test network. <a href="https://github.com/mallison031/sachet">See the code and how to run it</a></p>
      )}
    </main>
  )
}

function BillOutcome({ title, bill: { totals }, report }: BillResult) {
  return (
    <section>
      <h2>{verdict(report)}</h2>
      <p>{title}. It says {formatTokens(totals.paidBase)} XLM was paid and {formatTokens(totals.refundedBase)} XLM came back.</p>
      <Checks checks={report.checks} />
    </section>
  )
}

function ProofOutcome({ proof: { seller, text }, report: { isProven, billed, received, checks } }: ProofResult) {
  return (
    <section>
      <h2>{isProven ? `Proven: the seller billed ${billed} characters for ${received}` : 'This file does not prove that a seller billed too much'}</h2>
      <p>The piece says “{text}”. The bill for it says {billed} characters. The seller is <a href={`${EXPLORER}/account/${seller}`} target="_blank" rel="noreferrer">{shortAddress(seller)}</a>.</p>
      <Checks checks={checks} />
    </section>
  )
}
