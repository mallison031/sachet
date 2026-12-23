import type { GatewayInfo } from '@sachet/cli/client'
import { readGatewayInfo } from '@sachet/cli/client'
import { useCallback, useEffect, useState } from 'react'
import { Chat } from './Chat.js'
import { StatementView } from './StatementView.js'
import { StartView } from './StartView.js'
import { explain, forget, GATEWAY, load, save, type Saved } from './session.js'

/** Shows the start, chat or statement screen for the saved session. */
export function App() {
  const [info, setInfo] = useState<GatewayInfo | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(load)

  const connect = useCallback(() => {
    setProblem(null)
    readGatewayInfo(GATEWAY).then(setInfo, (error: unknown) => setProblem(explain(error)))
  }, [])
  useEffect(connect, [connect])

  const update = useCallback((next: Saved) => {
    save(next)
    setSaved(next)
  }, [])
  const restart = () => {
    forget()
    setSaved(null)
  }

  if (saved?.closed) return <StatementView saved={saved} naira={info?.naira ?? null} onRestart={restart} />
  if (saved?.session) return <Chat saved={saved} info={info} onChange={update} />
  return (
    <StartView info={info} problem={problem} previous={saved} onRetry={connect} onOpened={update} />
  )
}
