import { describe, expect, it } from 'vitest'
import { formatAnswer, type Run } from './format.js'

/** Shows each block with its text cut back out of the answer, so positions are tested too. */
function read(answer: string) {
  const text = (runs: Run[]) =>
    runs
      .map(({ start, end, look, text: swapped }) => {
        const shown = swapped ?? answer.slice(start, end)
        return look ? `<${look}>${shown}</${look}>` : shown
      })
      .join('')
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

  it.each([
    ['\\( I = P \\times r \\times t \\)', 'I = P × r × t'],
    ['\\( A = P \\left(1 + \\dfrac{r}{n}\\right)^{nt} \\)', 'A = P (1 + r/n)ⁿᵗ'],
    ['so \\( A = P (1 + r)^t \\).', 'so A = P (1 + r)ᵗ.'],
    ['\\(\\frac{P + I}{2 n}\\)', '(P + I)/(2 n)'],
    ['\\(\\frac12 + x_1^2\\)', '1/2 + x₁²'],
    ['\\(\\frac{\\frac{a}{b}}{c}\\)', '(a/b)/c'],
    ['\\(\\sqrt{a+b} \\le \\sqrt{4}\\)', '√(a+b) ≤ √4'],
    ['\\(\\text{Interest} = 12\\%\\)', 'Interest = 12%'],
    ['\\(x^{a/2} + \\sin y\\)', 'x^(a/2) + sin y'],
    ['$$₦200{,}000 \\times 0.12$$', '₦200,000 × 0.12'],
    ['$a \\times b$ costs $5 or $10', 'a × b costs $5 or $10'],
  ])('shows the formula %s in plain text', (line, shown) => {
    expect(read(line)).toEqual([`text: ${shown}`])
  })

  it('shows a formula on its own lines, in bold, lists and tables', () => {
    expect(read('Sum:\n\\[\nI = ₦200{,}000 \\times 2\n\\]\nDone')).toEqual(['text: Sum:', 'text: I = ₦200,000 × 2', 'text: Done'])
    expect(read('**\\(a \\times b\\)**')[0]).toContain('×')
    expect(read('- \\(P\\) = money')).toEqual([['• P = money']])
    expect(read('| \\( a \\times b \\) | c |')).toEqual([{ header: false, rows: [['a × b', 'c']] }])
  })

  it('shows a formula that is still arriving, one payment at a time', () => {
    const answer = 'So \\( A = \\dfrac{P + I}{n} \\) and \\[ x^{2} \\] end'
    for (let length = 0; length <= answer.length; length++) expect(() => read(answer.slice(0, length))).not.toThrow()
    expect(read('So \\( A = P \\times')).toEqual(['text: So A = P ×'])
  })

  it('leaves prices, paths and code alone', () => {
    for (const line of ['It costs $5, not $10.', 'C:\\temp\\new', 'a_1 and x^2', 'f(x) [1]']) expect(read(line)).toEqual([`text: ${line}`])
    expect(read('`\\(a \\times b\\)`')).toEqual(['text: <code>\\(a \\times b\\)</code>'])
    expect(read('```\n\\(a \\times b\\)\n```')).toEqual(['code: \\(a \\times b\\)'])
  })

  it('handles an empty answer', () => {
    expect(read('')).toEqual([])
  })
})
