import { fitHistory, OverchargeError, type GatewayInfo, type PaidChunk } from '@sachet/cli/client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Answer } from './Answer.js'
import { Meter } from './Meter.js'
import { Progress } from './Progress.js'
import { ProofNotice } from './ProofNotice.js'
import { Recovery } from './Recovery.js'
import { buyerFor, explain, payerName, toMessages, type Saved, type Turn } from './session.js'

const DEFAULT_PROMPT_CHARS = 8000

interface Props {
  saved: Saved
  info: GatewayInfo | null
  onChange: (saved: Saved) => void
}

/** Says a wait in whole minutes or hours. */
function formatWait(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  const [count, unit] = minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute']
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}

/** Questions to start with. The last one also shows that answers can hold a table. */
const EXAMPLES = [
  'Write a short, polite message asking a customer to pay me',
  'Explain loan interest with a simple example in naira',
  'Make a table of 5 cheap meals and what goes in them',
]

/** The conversation, with the payment strip beside it. */
export function Chat({ saved, info, onChange }: Props) {
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState<'answering' | 'closing' | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [closeFailed, setCloseFailed] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const stopped = useRef(false)
  const conversation = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const buyer = useMemo(
    () => buyerFor(saved),
    // The buyer depends only on which session is open, not on its messages.
    [saved.session?.id],
  )
  const { turns, session } = saved
  const chunks = turns.flatMap((turn) => (turn.role === 'assistant' ? turn.chunks : []))
  const maxChars = info?.maxPromptChars ?? DEFAULT_PROMPT_CHARS

  useEffect(() => {
    // New pieces must not pull the page away from the payment someone is looking at.
    if (selected !== null) return
    // Newer browsers return a promise here, which React would take for a cleanup function.
    void end.current?.scrollIntoView({ block: 'end' })
  }, [turns])

  useEffect(() => {
    // Some pieces hold only marks or spaces, which are not shown.
    const paidText = [...(conversation.current?.querySelectorAll('[data-selected]') ?? [])].find((part) => part.textContent.trim())
    void paidText?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [selected])

  const ask = async () => {
    const text = draft.trim()
    if (!text || busy) return
    const asked: Turn[] = [...turns, { role: 'user', text }]
    const answer: PaidChunk[] = []
    const show = (more: Partial<Saved> = {}) => onChange({ ...saved, turns: [...asked, { role: 'assistant', chunks: [...answer] }], ...more })
    stopped.current = false
    setDraft('')
    setFailure(null)
    setSelected(null)
    setBusy('answering')
    show()
    try {
      for await (const chunk of buyer.ask(fitHistory(toMessages(asked), maxChars))) {
        answer.push(chunk)
        show()
        if (stopped.current) break
      }
    } catch (error) {
      if (error instanceof OverchargeError) {
        answer.push(error.chunk)
        show({ proof: error.proof })
      } else {
        setFailure(explain(error))
      }
    } finally {
      setBusy(null)
    }
  }

  const close = async () => {
    setFailure(null)
    setBusy('closing')
    try {
      const { closedTx, statement } = await buyer.close()
      onChange({ ...saved, closed: { txHash: closedTx, statement } })
    } catch (error) {
      setFailure(explain(error))
      setCloseFailed(true)
      setBusy(null)
    }
  }

  return (
    <div className="chat">
      <header>
        <h1>Sachet</h1>
        <button type="button" className="quiet" onClick={() => void close()} disabled={busy !== null}>
          {busy === 'closing' ? (
            <>
              <span>Closing</span>
              <span className="btn-dots" aria-hidden="true"><i /><i /><i /></span>
            </>
          ) : (
            'Close and get my change'
          )}
        </button>
      </header>

      <Meter
        chunks={chunks}
        depositBase={session?.depositBase ?? 0n}
        openingFeeBase={session?.openingFeeBase ?? 0n}
        naira={info?.naira ?? null}
        selected={selected}
        onSelect={setSelected}
      />

      <main>
        <div ref={conversation} className="turns" aria-live="polite">
          {turns.length === 0 && (
            <>
            <p className="empty">Your deposit is ready. Ask something below. Nothing is paid until the first piece of an answer arrives.{info?.idleCloseMs && ` If you leave, the session closes after ${formatWait(info.idleCloseMs)} without a payment and your change goes back to ${payerName(saved)}.`}</p>
            <ul className="examples" aria-label="Questions to try">
              {EXAMPLES.map((text) => (
                <li key={text}><button type="button" className="quiet" onClick={() => setDraft(text)}>{text}</button></li>
              ))}
            </ul>
            </>
          )}
          {turns.map((turn, index) =>
            turn.role === 'user' ? (
              <p key={index} className="question">{turn.text}</p>
            ) : (
              <div key={index} className="answer">
                <Answer chunks={turn.chunks} selected={selected} />
                {busy === 'answering' && index === turns.length - 1 && (
                  <div className="waiting" role="status">
                    <div className="waiting-head">
                      <span className="orb-ring" aria-hidden="true" />
                      <span>Paying for the next piece…</span>
                    </div>
                    {turn.chunks.length === 0 && (
                      <div className="skeleton-lines" aria-hidden="true">
                        <div className="skeleton w1" />
                        <div className="skeleton w2" />
                        <div className="skeleton w3" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            ),
          )}
          <div ref={end} />
        </div>

        {saved.proof && <ProofNotice proof={saved.proof} />}
        {failure && <p className="notice" role="alert">{failure}</p>}
        {(closeFailed || saved.recoverFrom !== null) && <Recovery saved={saved} onChange={onChange} />}

        {busy === 'closing' && <Progress step="Closing on Stellar" hint="Your change is on its way back. This usually takes about 10 seconds." />}
        <form
          hidden={busy === 'closing' || saved.proof !== null}
          onSubmit={(event) => {
            event.preventDefault()
            void ask()
          }}
        >
          <label htmlFor="question">Your question</label>
          <textarea
            id="question"
            rows={2}
            maxLength={maxChars}
            placeholder="Ask anything, e.g. 'Explain loan interest with a ₦50,000 example'"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void ask()
              }
            }}
          />
          {busy === 'answering' ? (
            <button type="button" onClick={() => (stopped.current = true)}>Stop paying</button>
          ) : (
            <button type="submit" disabled={!draft.trim() || busy !== null}>Ask</button>
          )}
        </form>
      </main>
    </div>
  )
}
