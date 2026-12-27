import { checkedPieces, countPiece, formatTokens, WrongCountError, type PieceClaim } from '@sachet/core'
import { useEffect, useRef, useState } from 'react'
import { readBill } from './bill.js'
import { RECORDED_ANSWER, RECORDED_QUESTION } from './recorded-chat.js'
import { PADDED_PIECES, recordedPieces } from './recorded-pieces.js'

const PIECE_MS = 1100

interface Line {
  text: string
  billed: number
  received: number
  /** The running total on the real bill. The pretend seller has none. */
  paidBase: bigint | null
}
interface Run {
  kind: 'recorded' | 'padded'
  lines: Line[]
  ending: string | null
}

const loadBill = async () => readBill((await import('../../../docs/sample-statement.json?raw')).default)

/** Shows how paying by the character works, with nothing live behind it, so it also works when the chat is down. */
export function Replay({ onShowProof }: { onShowProof: () => void }) {
  const [run, setRun] = useState<Run | null>(null)
  const turn = useRef(0)
  useEffect(() => () => void turn.current++, [])
  const isPlaying = run !== null && run.ending === null

  const play = async (kind: Run['kind']) => {
    const mine = ++turn.current
    const show = (lines: Line[], ending: string | null) => {
      if (turn.current === mine) setRun({ kind, lines, ending })
    }
    const lines: Line[] = []
    show(lines, null)
    try {
      const bill = kind === 'recorded' ? await loadBill() : null
      const pieces: (PieceClaim & { cumulativeBase?: bigint })[] = bill ? recordedPieces(bill, RECORDED_ANSWER) : PADDED_PIECES
      // The same check a buyer's app makes before it signs the next payment.
      for await (const { units, text, cumulativeBase } of checkedPieces(slowly(pieces, () => turn.current === mine))) {
        lines.push({ text, billed: units, received: countPiece(text), paidBase: cumulativeBase ?? null })
        show([...lines], null)
      }
      if (bill) {
        show(lines, `Closed. ${bill.totals.units} characters billed, ${countPiece(RECORDED_ANSWER)} counted. ${formatTokens(bill.totals.paidBase)} test XLM was paid and ${formatTokens(bill.totals.refundedBase)} came back.`)
      }
    } catch (error) {
      if (!(error instanceof WrongCountError)) return show(lines, 'The replay did not load. Reload the page and try again.')
      const stopped = PADDED_PIECES[lines.length]
      if (stopped) lines.push({ text: stopped.text, billed: error.billed, received: error.received, paidBase: null })
      show([...lines], `Stopped. The seller billed ${error.billed} characters but sent ${error.received}, so the app pays for nothing more.`)
    }
  }

  return (
    <section className="replay" aria-label="See how it works">
      <h2>See how it works</h2>
      <p>Nothing is paid here. The first is a recording of a real paid chat from 27 December 2026. The second is a pretend seller that cheats.</p>
      <div className="actions">
        <button type="button" className="quiet" disabled={isPlaying} onClick={() => void play('recorded')}>Play a real chat</button>
        <button type="button" className="quiet" disabled={isPlaying} onClick={() => void play('padded')}>Bill 12 characters for 10</button>
      </div>
      {run && (
        <div className="replay-run">
          <p><small>{run.kind === 'recorded' ? 'Recording. ' + RECORDED_QUESTION : 'Example with a pretend seller. No payment is made.'}</small></p>
          <ol>
            {run.lines.map(({ text, billed, received, paidBase }, index) => (
              <li key={index} data-ok={billed === received}>
                <p>{text}</p>
                <small>Billed {billed}, counted {received}{paidBase !== null && `. ${formatTokens(paidBase)} XLM paid so far`}</small>
              </li>
            ))}
          </ol>
          <p role="status">{run.ending && <strong>{run.ending}</strong>}</p>
          {run.kind === 'padded' && run.ending && (
            <p>In a real sale the seller signs every piece, so the buyer now holds proof. <button type="button" className="link" onClick={onShowProof}>See a real one</button></p>
          )}
        </div>
      )}
    </section>
  )
}

/** Hands over one piece at a time, slowly enough to read, until the viewer leaves. */
async function* slowly<T>(items: T[], isWatched: () => boolean): AsyncGenerator<T> {
  for (const item of items) {
    await new Promise((resolve) => setTimeout(resolve, PIECE_MS))
    if (!isWatched()) return
    yield item
  }
}
