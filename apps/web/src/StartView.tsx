import type { GatewayInfo } from '@sachet/cli/client'
import { formatNaira, formatTokens } from '@sachet/core'
import { useState } from 'react'
import { ApprovalPrompt, useApproval } from './approval.js'
import { getTestMoney } from './free-money.js'
import { Money } from './Money.js'
import { Progress } from './Progress.js'
import { Recovery } from './Recovery.js'
import { EmptyWallet, explain, isUnfinished, load, open, type Saved } from './session.js'
import { TopUp } from './TopUp.js'
import { shortAddress } from './short-address.js'
import { connectWallet, prepareWallet, WALLETS, type WalletId, type WalletRef } from './wallet.js'

const DEPOSITS = [10_000_000n, 20_000_000n, 50_000_000n]
const WALLET_IDS = Object.keys(WALLETS) as WalletId[]

interface Props {
  info: GatewayInfo | null
  problem: string | null
  previous: Saved | null
  onRetry: () => void
  onOpened: (saved: Saved) => void
  onCheckBill: () => void
}

/** First screen: choose a deposit and open a session. */
export function StartView({ info, problem, previous, onRetry, onOpened, onCheckBill }: Props) {
  const [deposit, setDeposit] = useState(DEPOSITS[0] as bigint)
  const [step, setStep] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [choice, setChoice] = useState<WalletId | null>(null)
  const [isChoosing, setIsChoosing] = useState(false)
  const [wallet, setWallet] = useState<WalletRef | null>(null)
  const [isEmpty, setIsEmpty] = useState(false)
  const [isToppingUp, setIsToppingUp] = useState(false)
  const { prompt, approve } = useApproval()
  const priced = (amount: bigint) =>
    info?.naira ? `about ${formatNaira(amount, info.naira.perToken)} (${formatTokens(amount)} XLM)` : `${formatTokens(amount)} XLM`
  const unfinished = isUnfinished(previous)
  const isConnected = choice === null || wallet?.id === choice

  const choose = (id: WalletId | null) => {
    setChoice(id)
    setWallet(null)
    setIsEmpty(false)
    setFailure(null)
    if (id) prepareWallet(id)
  }

  /** Runs one step at a time, and shows what went wrong. */
  const run = async (label: string, work: () => Promise<void>) => {
    setFailure(null)
    setStep(label)
    try {
      await work()
    } catch (error) {
      setFailure(explain(error))
      setIsEmpty(error instanceof EmptyWallet)
      // A deposit may have been sent before this failed. Without this, a second try would deposit twice.
      const stored = load()
      if (stored) onOpened(stored)
    } finally {
      setStep(null)
    }
  }
  const connect = (id: WalletId) =>
    run(`Connecting to ${WALLETS[id].name}`, async () => {
      setWallet(await approve(WALLETS[id].name, false, () => connectWallet(id)))
    })
  const fill = ({ address }: WalletRef) =>
    run('Adding free test money', async () => {
      await getTestMoney(address)
      setIsEmpty(false)
    })

  const start = async () => {
    if (!info || step) return
    await run('Starting', async () => onOpened(await open(info, deposit, setStep, previous, choice && wallet, approve)))
  }

  return (
    <main className="start">
      <div className="pack">
        <h1>Sachet</h1>
        <div className="pitch">
          <p><strong>Pay for AI by the piece, with a bill both sides sign.</strong></p>
          <p>Put down a small deposit, pay for each piece of an answer as it arrives, and take back what you don’t use. No monthly plan.</p>
          <p>Sachet does not make the AI. Your browser counts every character, and the seller signs every piece. If the seller bills too much, you hold the proof.</p>
          <button type="button" className="quiet" onClick={onCheckBill} disabled={step !== null}>Check a real bill, a forged one and a proof</button>
        </div>

        {info && !unfinished && (
          <fieldset disabled={step !== null}>
            <legend>Your deposit</legend>
            <div className="deposits">
              {DEPOSITS.filter((amount) => amount <= info.maxDepositBase).map((amount) => (
                <label key={String(amount)}>
                  <input type="radio" name="deposit" checked={deposit === amount} onChange={() => setDeposit(amount)} />
                  <span>
                    <Money amount={amount} naira={info.naira} />
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {info && !unfinished && !isChoosing && (
          <div className="payer">
            <p>Paid from a free test wallet, made for you in this browser.</p>
            <button type="button" onClick={() => setIsChoosing(true)} disabled={step !== null || isToppingUp}>Use another wallet</button>
          </div>
        )}
        {info && !unfinished && !isChoosing && (
          <TopUp previous={previous} isDisabled={step !== null} onBusy={setIsToppingUp} onWallet={onOpened} />
        )}
        {info && !unfinished && isChoosing && (
          <fieldset disabled={step !== null}>
            <legend>Pay from</legend>
            <div className="deposits payers">
              <label>
                <input type="radio" name="payer" autoFocus checked={choice === null} onChange={() => choose(null)} />
                <span><strong>Free test wallet</strong><small>Made for you in this browser</small></span>
              </label>
              {WALLET_IDS.map((id) => (
                <label key={id}>
                  <input type="radio" name="payer" checked={choice === id} onChange={() => choose(id)} />
                  <span><strong>{WALLETS[id].name}</strong><small>{WALLETS[id].about}</small></span>
                </label>
              ))}
            </div>
            {wallet && <p className="connected">Connected to {shortAddress(wallet.address)}</p>}
          </fieldset>
        )}
        {unfinished && !step && <p>{previous?.deposit ? 'Your deposit is on Stellar, but the session did not finish opening.' : 'You approved a deposit, but this page closed before its result was known.'}</p>}

        {problem ? (
          <button type="button" onClick={onRetry}>Try to connect again</button>
        ) : prompt ? (
          <ApprovalPrompt prompt={prompt} />
        ) : step ? (
          <Progress step={step} hint="This usually takes about 15 seconds. Keep this page open." />
        ) : wallet && isEmpty ? (
          <button type="button" onClick={() => void fill(wallet)}>Add free test money to it</button>
        ) : choice && !isConnected && !unfinished ? (
          <button type="button" onClick={() => void connect(choice)} disabled={!info}>Connect {WALLETS[choice].name}</button>
        ) : (
          <button type="button" onClick={() => void start()} disabled={!info || isToppingUp}>
            {unfinished ? 'Finish opening' : 'Open a sachet'}
          </button>
        )}
        <p className="notice" role="status">{problem ?? failure ?? ''}</p>
        {previous?.deposit && !step && <Recovery saved={previous} onChange={onOpened} />}
      </div>

      <div className="small-print">
        {info && (
          <p>
            1,000 characters, a long paragraph, cost {priced(info.pricePer1kUnitsBase)}. {info.openingFeeBase ? `Your first payment also includes ${priced(info.openingFeeBase)} for closing the session on Stellar. ` : ''}Answers come from {info.model}.{info.modelHost ? ` Your questions are sent to ${info.modelHost}, which runs the model, so do not type anything private.` : ''}
          </p>
        )}
        <p>This runs on Stellar’s test network with free test money. {choice ? 'Your wallet pays the deposit and gets the change. A key made in this browser signs the small payments, and can never spend more than the deposit.' : 'The keys are made in this browser and stay here.'}</p>
        {info?.naira && <p>Naira amounts are a guide only, using the rate on {info.naira.asOf}.</p>}
      </div>
    </main>
  )
}
