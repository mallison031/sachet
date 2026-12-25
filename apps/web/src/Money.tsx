import type { GatewayInfo } from '@sachet/cli/client'
import { formatNaira, formatTokens } from '@sachet/core'

interface Props {
  amount: bigint
  naira: GatewayInfo['naira']
}

/** An amount in naira, with the exact XLM below it. Only XLM when there is no naira rate. */
export function Money({ amount, naira }: Props) {
  const exact = `${formatTokens(amount)} XLM`
  if (!naira) return <strong>{exact}</strong>
  return (
    <>
      <strong>about {formatNaira(amount, naira.perToken)}</strong>
      <small>{exact}</small>
    </>
  )
}
