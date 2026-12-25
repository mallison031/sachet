import { useState } from 'react'
import { ApprovalPrompt, useApproval } from './approval.js'
import { beginRecovery, completeRecovery, explain, type Saved } from './session.js'

/** Takes the deposit back from the chain when the gateway will not close. */
export function Recovery({ saved, onChange }: { saved: Saved; onChange: (saved: Saved) => void }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const { prompt, approve } = useApproval()
  const started = saved.recoverFrom !== null

  const act = async () => {
    setBusy(true)
    setNote('')
    try {
      if (!started) {
        onChange({ ...saved, recoverFrom: await beginRecovery(saved, approve) })
      } else {
        const txHash = await completeRecovery(saved, approve)
        if (txHash) onChange({ ...saved, closed: { txHash, statement: null } })
        else setNote('The wait is not over yet. Try again later. You can close this page meanwhile.')
      }
    } catch (error) {
      setNote(explain(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="recovery">
      <h2>Take your deposit back without the gateway</h2>
      <p>
        {started
          ? 'The wait has started. When it ends, collect whatever is left in your deposit.'
          : 'If closing keeps failing, start this on Stellar yourself. The gateway then has about an hour to collect what you paid. After that, the rest is yours.'}
      </p>
      {prompt ? (
        <ApprovalPrompt prompt={prompt} />
      ) : (
        <button type="button" className="quiet" onClick={() => void act()} disabled={busy}>
          {busy ? 'Working on Stellar…' : started ? 'Collect my deposit' : 'Start taking it back'}
        </button>
      )}
      <p role="status">{note}</p>
    </section>
  )
}
