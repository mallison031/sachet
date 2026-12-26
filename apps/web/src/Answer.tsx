import type { PaidChunk } from '@sachet/cli/client'
import { formatAnswer, type Run } from './format.js'

const TAGS = { bold: 'strong', italic: 'em', code: 'code' } as const

interface Props {
  chunks: PaidChunk[]
  /** The payment whose text is highlighted. */
  selected: number | null
}

/** An answer with its bold text, lists and tables, still split by the payment that bought each part. */
export function Answer({ chunks, selected }: Props) {
  let length = 0
  const parts = chunks.map(({ seq, text }) => {
    const start = length
    length += text.length
    return { seq, text, start, end: length }
  })
  const show = (runs: Run[]) =>
    runs.map(({ start, end, look, text: swapped }, index) => {
      const Tag = look ? TAGS[look] : 'span'
      return (
        <Tag key={index}>
          {swapped !== undefined ? (
            <span data-selected={parts.some(({ seq, start: from, end: to }) => seq === selected && from < Math.max(end, start + 1) && to > start) || undefined}>
              {swapped}
            </span>
          ) : parts
            .filter((part) => part.start < end && part.end > start)
            .map(({ seq, text, start: from }) => (
              <span key={seq} data-selected={selected === seq || undefined}>
                {text.slice(Math.max(0, start - from), end - from)}
              </span>
            ))}
        </Tag>
      )
    })

  return formatAnswer(chunks.map(({ text }) => text).join('')).map((block, index) => {
    if (block.kind === 'list') {
      return (
        <ul key={index}>
          {block.items.map(({ marker, depth, runs }, item) => (
            <li key={item} style={{ marginLeft: `${depth}rem` }}><span>{marker}</span><div>{show(runs)}</div></li>
          ))}
        </ul>
      )
    }
    if (block.kind === 'table') {
      const [first = [], ...others] = block.rows
      const rows = block.hasHeader ? others : block.rows
      return (
        <div key={index} className="table" role="region" aria-label="Table" tabIndex={0}>
          <table>
            {block.hasHeader && <thead><tr>{first.map((cell, column) => <th key={column} scope="col">{show(cell)}</th>)}</tr></thead>}
            <tbody>
              {rows.map((row, line) => <tr key={line}>{row.map((cell, column) => <td key={column}>{show(cell)}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      )
    }
    if (block.kind === 'heading') return <h2 key={index}>{show(block.runs)}</h2>
    if (block.kind === 'code') return <pre key={index}>{show(block.runs)}</pre>
    return <p key={index}>{show(block.runs)}</p>
  })
}
