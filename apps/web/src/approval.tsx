import { useCallback, useState } from 'react'
import type { Approve } from './wallet.js'

/** What the buyer has to do in their wallet now. */
export interface Prompt {
  wallet: string
  /** Present while the buyer still has to open the wallet's window. */
  openWallet?: () => void
  cancel: () => void
}

/** Tracks one request to the buyer's wallet. Cancelling matters because a closed window never answers. */
export function useApproval(): { prompt: Prompt | null; approve: Approve } {
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const approve = useCallback<Approve>(
    (wallet, needsClick, ask) =>
      new Promise((resolve, reject) => {
        let isOver = false
        const finish = (settle: () => void) => {
          if (isOver) return
          isOver = true
          setPrompt(null)
          settle()
        }
        const cancel = () => finish(() => reject(new Error('You cancelled. Nothing was sent.')))
        const openWallet = () => {
          setPrompt({ wallet, cancel })
          ask().then(
            (value) => finish(() => resolve(value)),
            (error: unknown) => finish(() => reject(error as Error)),
          )
        }
        if (needsClick) setPrompt({ wallet, openWallet, cancel })
        else openWallet()
      }),
    [],
  )
  return { prompt, approve }
}

/** Buttons for the request that is waiting on the buyer. */
export function ApprovalPrompt({ prompt }: { prompt: Prompt }) {
  const { wallet, openWallet, cancel } = prompt
  return (
    <div className="approval" role="group" aria-label={`Approve in ${wallet}`}>
      {openWallet ? (
        <button type="button" autoFocus onClick={openWallet}>Approve in {wallet}</button>
      ) : (
        <p role="status">Waiting for you in {wallet}…</p>
      )}
      <button type="button" className="quiet" onClick={cancel}>Cancel</button>
    </div>
  )
}
