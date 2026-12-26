import { describe, expect, it } from 'vitest'
import { formatAnswer, type Run } from './format.js'

/** Shows each block with its text cut back out of the answer, so positions are tested too. */
function read(answer: string) {
  const text = (runs: Run[]) =>
    runs.map(({ start, end, look }) => (look ? `<${look}>${answer.slice(start, end)}</${look}>` : answer.slice(start, end))).join('')
  return formatAnswer(answer).map((block) => {
    if (block.kind === 'list') return block.items.map(({ marker, depth, runs }) => `${' '.repeat(depth)}${marker} ${text(runs)}`)
    if (block.kind === 'table') return { header: block.hasHeader, rows: block.rows.map((row) => row.map(text)) }
    return `${block.kind}: ${text(block.runs)}`
  })
}

describe('formatAnswer', () => {
  it('keeps plain text and its line breaks', () => {
    expect(read('One.\nTwo.\n\nThree.')).toEqual(['text: One.\nTwo.', 'text: Three.'])
  })

  it('reads bold, italic, code and headings', () => {
    expect(read('## Why\n**Bold** and *soft* and `code`.')).toEqual([
      'heading: Why',
      'text: <bold>Bold</bold> and <italic>soft</italic> and <code>code</code>.',
    ])
  })

  it('reads lists, with their numbers and levels', () => {
    expect(read('- *LLM* is one\n  - inner\n\n1. First\n2) Second')).toEqual([
      ['• <italic>LLM</italic> is one', ' • inner'],
      ['1. First', '2) Second'],
    ])
  })

  it('reads a table and drops its ruled line', () => {
    expect(read('| A | B |\n|---|:-:|\n| **x** | |\n| y | z')).toEqual([
      { header: true, rows: [['A', 'B'], ['<bold>x</bold>', ''], ['y', 'z']] },
    ])
  })

  it('leaves sums, names and unfinished marks alone', () => {
    for (const line of ['2*3*4 = 24', '2 * 3 * 4', '2**3**2', 'my_file_name', '**not closed', 'a | b', '<b>x</b>']) {
      expect(read(line)).toEqual([`text: ${line}`])
    }
  })

  it('shows code as it is, even before it is closed', () => {
    expect(read('```js\nconst a = **1**\n\n- b\n```\nDone')).toEqual(['code: const a = **1**\n\n- b', 'text: Done'])
    expect(read('```\n# x')).toEqual(['code: # x'])
  })

  it('handles an empty answer', () => {
    expect(read('')).toEqual([])
  })
})
