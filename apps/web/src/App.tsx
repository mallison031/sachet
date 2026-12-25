import type { GatewayInfo } from '@sachet/cli/client'
import { readGatewayInfo } from '@sachet/cli/client'
import { useCallback, useEffect, useState } from 'react'
import { BillCheck } from './BillCheck.js'
import { Chat } from './Chat.js'
import { StatementView } from './StatementView.js'
import { StartView } from './StartView.js'
import { explain, forget, GATEWAY, load, save, type Saved } from './session.js'

/** Opens the bill checker directly, for a link that needs no session. */
const CHECK_LINK = '#check-a-bill'

/** Shows the start, chat or statement screen for the saved session. */
export function App() {
  const [info, setInfo] = useState<GatewayInfo | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(load)
  const [isChecking, setIsChecking] = useState(() => window.location.hash === CHECK_LINK)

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

  const showChecker = (show: boolean) => {
    window.history.replaceState(null, '', show ? CHECK_LINK : window.location.pathname)
    setIsChecking(show)
  }

  if (isChecking) return <BillCheck onBack={() => showChecker(false)} />
  if (saved?.closed) return <StatementView saved={saved} naira={info?.naira ?? null} onRestart={restart} />
  if (saved?.session) return <Chat saved={saved} info={info} onChange={update} />
  return (
    <StartView info={info} problem={problem} previous={saved} onRetry={connect} onOpened={update} onCheckBill={() => showChecker(true)} />
  )
}
