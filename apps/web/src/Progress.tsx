import { useEffect, useState, type CSSProperties } from 'react'

interface Stage {
  /** Where the bar starts and stops, from 0 to 1. Only the end of the whole wait fills it. */
  from: number
  to: number
  seconds: number
}

/** How long each step usually takes. A guess from our own testnet runs, and only used to move the bar. */
const STAGES: Record<string, Stage> = {
  'Getting free test money': { from: 0, to: 0.4, seconds: 5 },
  'Checking your wallet': { from: 0, to: 0.1, seconds: 1 },
  'Preparing your deposit': { from: 0.1, to: 0.4, seconds: 3 },
  'Locking your deposit on Stellar': { from: 0.4, to: 0.85, seconds: 7 },
  'Looking for your deposit on Stellar': { from: 0, to: 0.85, seconds: 8 },
  'Connecting to Sachet': { from: 0.85, to: 0.97, seconds: 2 },
}
const OTHER: Stage = { from: 0, to: 0.95, seconds: 9 }
const SLOW_AFTER_MS = 25_000

/** A bar for a wait on Stellar. It eases to the end of each step and stops there until the step is really over. */
export function Progress({ step, hint }: { step: string; hint: string }) {
  const [isSlow, setIsSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])
  const { from, to, seconds } = STAGES[step] ?? OTHER
  const style = { '--from': from, '--to': to, '--seconds': `${seconds}s` } as CSSProperties
  return (
    <div className="progress">
      <p role="status"><strong>{step}…</strong></p>
      <div className="track" role="progressbar" aria-label={step}>
        <div key={step} style={style} />
        <span className="track-glow" aria-hidden="true" />
      </div>
      <p><small>{isSlow ? 'Still working. Stellar is slower than usual, so keep this page open.' : hint}</small></p>
    </div>
  )
}
