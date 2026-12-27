import type { GatewayInfo, PaidChunk } from '@sachet/cli/client'
import { formatTokens } from '@sachet/core'
import { useEffect, useRef } from 'react'
import { Money } from './Money.js'

interface Props {
  chunks: PaidChunk[]
  depositBase: bigint
  openingFeeBase: bigint
  naira: GatewayInfo['naira']
  selected: number | null
  onSelect: (seq: number | null) => void
}

/** The hanging strip: one sachet for each payment, with the running total on top. */
export function Meter({ chunks, depositBase, openingFeeBase, naira, selected, onSelect }: Props) {
  const strip = useRef<HTMLOListElement>(null)
  const paid = chunks.at(-1)?.paidBase ?? 0n
  useEffect(() => {
    const list = strip.current
    if (list) list.scrollTo({ top: list.scrollHeight, left: list.scrollWidth })
  }, [chunks.length])

  return (
    <aside className="meter" aria-label="What you have paid">
      <dl>
        <div>
          <dt>Paid</dt>
          <dd><Money amount={paid} naira={naira} /></dd>
        </div>
        <div>
          <dt>Still yours</dt>
          <dd><Money amount={depositBase - paid} naira={naira} /></dd>
        </div>
      </dl>
      <ol ref={strip}>
        {chunks.map(({ seq, units, priceBase }) => (
          <li key={seq}>
            <button
              type="button"
              className="packet"
              aria-pressed={selected === seq}
              aria-label={`Payment ${seq}, ${formatTokens(priceBase)} XLM for ${units} ${units === 1 ? 'character' : 'characters'}. ${seq === 1 && openingFeeBase > 0n ? `Includes the ${formatTokens(openingFeeBase)} XLM opening charge. ` : ''}Show its text.`}
              onClick={() => onSelect(selected === seq ? null : seq)}
            >
              <span>{formatTokens(priceBase)}</span>
              <small>{units} {units === 1 ? 'character' : 'characters'}{seq === 1 && openingFeeBase > 0n && ' + fee'}</small>
            </button>
          </li>
        ))}
      </ol>
    </aside>
  )
}
