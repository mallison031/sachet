import { formatTokens } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { useEffect, useRef, useState } from 'react'
import { explain, readyTestWallet, type Saved } from './session.js'
import { startTopUp, type Arrival, type TopUp as Transfer } from './cash-in.js'

interface Props {
  previous: Saved | null
  isDisabled: boolean
  /** Tells the page to hold back its own buttons while a transfer is running. */
  onBusy: (isBusy: boolean) => void
  /** Hands over the wallet that is topped up, so the same one pays the deposit. */
  onWallet: (saved: Saved) => void
}

/** Offers a practice bank transfer into the free test wallet. */
export function TopUp({ previous, isDisabled, onBusy, onWallet }: Props) {
  const [stage, setStage] = useState<'idle' | 'starting' | 'ready' | 'waiting'>('idle')
  const [transfer, setTransfer] = useState<Transfer | null>(null)
  const [arrival, setArrival] = useState<Arrival | null>(null)
  const [failure, setFailure] = useState('')
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  const move = (next: typeof stage) => {
    setStage(next)
    onBusy(next !== 'idle')
  }
  const attempt = async (work: () => Promise<void>) => {
    setFailure('')
    try {
      await work()
    } catch (error) {
      setFailure(explain(error))
      move('idle')
    }
  }
  const start = () =>
    attempt(async () => {
      setArrival(null)
      move('starting')
      const saved = readyTestWallet(previous)
      onWallet(saved)
      setTransfer(await startTopUp(Keypair.fromSecret(saved.funderSecret as string)))
      move('ready')
    })
  const openPage = (current: Transfer) => {
    // Browsers only allow a new tab straight after a click.
    window.open(current.page, '_blank', 'noopener')
    if (stage === 'waiting') return
    void attempt(async () => {
      move('waiting')
      stop.current = new AbortController()
      setArrival(await current.arrival(stop.current.signal))
      move('idle')
    })
  }
  const cancel = () => {
    stop.current?.abort()
    if (stage === 'ready') move('idle')
  }

  if (stage === 'idle') {
    return (
      <div className="payer">
        {arrival ? (
          <p role="status">
            {formatTokens(arrival.amountBase)} test XLM arrived in your test wallet.{' '}
            {arrival.txHash && <a href={`https://stellar.expert/explorer/testnet/tx/${arrival.txHash}`} target="_blank" rel="noreferrer">See it on Stellar</a>}
          </p>
        ) : (
          <button type="button" onClick={() => void start()} disabled={isDisabled}>Try a practice bank top-up</button>
        )}
        {failure && <p role="alert">{failure}</p>}
      </div>
    )
  }
  return (
    <section className="top-up" aria-label="Practice bank top-up">
      <p>This is a practice bank transfer, run by Stellar. There is no real money and no real bank. Do not type your real details.</p>
      {stage === 'starting' ? (
        <p role="status">Getting the practice bank’s page…</p>
      ) : (
        <>
          {stage === 'waiting' && <p role="status">Waiting for the money. Fill in the other tab, then come back here.</p>}
          <div className="actions">
            {transfer && <button type="button" className={stage === 'waiting' ? 'quiet' : ''} onClick={() => openPage(transfer)}>{stage === 'waiting' ? 'Open the page again' : 'Open the practice page'}</button>}
            <button type="button" className="quiet" onClick={cancel}>Cancel</button>
          </div>
        </>
      )}
    </section>
  )
}
