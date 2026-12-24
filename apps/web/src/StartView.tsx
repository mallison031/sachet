import type { GatewayInfo } from '@sachet/cli/client'
import { formatNaira, formatTokens } from '@sachet/core'
import { useState } from 'react'
import { Recovery } from './Recovery.js'
import { explain, open, type Saved } from './session.js'

const DEPOSITS = [10_000_000n, 20_000_000n, 50_000_000n]

interface Props {
  info: GatewayInfo | null
  problem: string | null
  previous: Saved | null
  onRetry: () => void
  onOpened: (saved: Saved) => void
}

/** First screen: choose a deposit and open a session. */
export function StartView({ info, problem, previous, onRetry, onOpened }: Props) {
  const [deposit, setDeposit] = useState(DEPOSITS[0] as bigint)
  const [step, setStep] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const unfinished = previous?.deposit != null

  const start = async () => {
    if (!info || step) return
    setFailure(null)
    try {
      onOpened(await open(info, deposit, setStep, previous))
    } catch (error) {
      setFailure(explain(error))
    } finally {
      setStep(null)
    }
  }

  return (
    <main className="start">
      <div className="pack">
        <h1>Sachet</h1>
        <p className="pitch">AI by the piece. Put down a small deposit, pay for each piece of the answer as it arrives, and take back what you don’t use.</p>

        {info && !unfinished && (
          <fieldset disabled={step !== null}>
            <legend>Your deposit</legend>
            <div className="deposits">
              {DEPOSITS.filter((amount) => amount <= info.maxDepositBase).map((amount) => (
                <label key={String(amount)}>
                  <input type="radio" name="deposit" checked={deposit === amount} onChange={() => setDeposit(amount)} />
                  <span>
                    <strong>{formatTokens(amount)} XLM</strong>
                    {info.naira && <small>about {formatNaira(amount, info.naira.perToken)}</small>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {unfinished && !step && <p>Your deposit is on Stellar, but the session did not finish opening.</p>}

        {problem ? (
          <button type="button" onClick={onRetry}>Try to connect again</button>
        ) : (
          <button type="button" onClick={() => void start()} disabled={!info || step !== null}>
            {step ? `${step}…` : unfinished ? 'Finish opening' : 'Open a sachet'}
          </button>
        )}
        <p className="notice" role="status">{problem ?? failure ?? ''}</p>
        {previous && unfinished && !step && <Recovery saved={previous} onChange={onOpened} />}
      </div>

      <div className="small-print">
        {info && (
          <p>
            {formatTokens(info.pricePer1kUnitsBase)} XLM buys 1,000 pieces, roughly 1,000 short words. {info.openingFeeBase ? `Your first payment also includes ${formatTokens(info.openingFeeBase)} XLM for closing the session on Stellar. ` : ''}Answers come from {info.model}.
          </p>
        )}
        <p>This runs on Stellar’s test network with free test money. The keys are made in this browser and stay here.</p>
        {info?.naira && <p>Naira amounts are a guide only, using the rate on {info.naira.asOf}.</p>}
      </div>
    </main>
  )
}
