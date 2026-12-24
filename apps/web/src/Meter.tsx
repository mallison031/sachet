import type { PaidChunk } from '@sachet/cli/client'
import { formatNaira, formatTokens } from '@sachet/core'
import { useEffect, useRef } from 'react'

interface Props {
  chunks: PaidChunk[]
  depositBase: bigint
  openingFeeBase: bigint
  naira: { perToken: string; asOf: string } | null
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
          <dd>{formatTokens(paid)} XLM</dd>
          {naira && <dd className="naira">about {formatNaira(paid, naira.perToken)}</dd>}
        </div>
        <div>
          <dt>Still yours</dt>
          <dd>{formatTokens(depositBase - paid)} XLM</dd>
          {naira && <dd className="naira">about {formatNaira(depositBase - paid, naira.perToken)}</dd>}
        </div>
      </dl>
      <ol ref={strip}>
        {chunks.map(({ seq, units, priceBase }) => (
          <li key={seq}>
            <button
              type="button"
              className="packet"
              aria-pressed={selected === seq}
              aria-label={`Payment ${seq}, ${formatTokens(priceBase)} XLM for ${units} pieces. ${seq === 1 && openingFeeBase > 0n ? `Includes the ${formatTokens(openingFeeBase)} XLM opening charge. ` : ''}Show its text.`}
              onClick={() => onSelect(selected === seq ? null : seq)}
            >
              <span>{formatTokens(priceBase)}</span>
              <small>{units} {units === 1 ? 'piece' : 'pieces'}{seq === 1 && openingFeeBase > 0n && ' + fee'}</small>
            </button>
          </li>
        ))}
      </ol>
    </aside>
  )
}
