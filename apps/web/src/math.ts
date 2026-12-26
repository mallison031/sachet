/** A stretch of the answer to show as something else. An empty stretch adds text between two characters. */
export interface Swap {
  start: number
  end: number
  text: string
}

// A lone $ is usually money, so it only counts as a formula when a command follows. A formula may still be arriving.
const FORMULA =
  /\\\([ \t]*([^\n]*?)(?:[ \t]*\\\)|$)|\\\[\s*([\s\S]*?)(?:\s*\\\]|\n\s*\n|$(?![\s\S]))|\$\$\s*([\s\S]*?)(?:\s*\$\$|\n\s*\n|$(?![\s\S]))|\$(?=\S)(?=[^$\n]*\\[a-zA-Z])([^$\n]*?\S)\$(?!\d)/gm
const COMMAND = /\\(?:([a-zA-Z]+)|[^\n])/y
const FRACTIONS = new Set(['frac', 'dfrac', 'tfrac', 'cfrac'])
/** Commands that only change how the formula looks. */
const DROPPED = new Set(
  'left right big Big bigg Bigg text textbf textit mathrm mathbf mathit mathsf operatorname boxed displaystyle limits'.split(' '),
)
const SYMBOLS: Record<string, string> = {
  times: '×', cdot: '·', div: '÷', pm: '±', approx: '≈', sim: '~', equiv: '≡',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', lt: '<', gt: '>', ne: '≠', neq: '≠',
  to: '→', rightarrow: '→', Rightarrow: '⇒', implies: '⇒', infty: '∞', sum: 'Σ', prod: 'Π', int: '∫',
  ldots: '…', cdots: '…', dots: '…', quad: '  ', qquad: '    ', circ: '°', degree: '°',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', omega: 'ω',
}
const RAISED = new Map([...'0123456789+-=()abcdeikmnoprtuvxyz'].map((letter, index) => [letter, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉⁱᵏᵐⁿᵒᵖʳᵗᵘᵛˣʸᶻ'][index]]))
const LOWERED = new Map([...'0123456789'].map((letter, index) => [letter, [...'₀₁₂₃₄₅₆₇₈₉'][index]]))
const NEEDS_BRACKETS = /[\s+\-*/=]|\\(?!text|mathrm|[%$,])/

/**
 * Finds formulas written in LaTeX, and says how to show them in plain text, such as "I = P × r × t".
 * It returns positions, so the page can still show which payment bought each part.
 */
export function plainFormulas(answer: string): Swap[] {
  const swaps: Swap[] = []
  const swap = (start: number, end: number, text: string) => {
    if (end > start || text) swaps.push({ start, end, text })
  }
  for (const match of answer.matchAll(FORMULA)) {
    const body = match[1] ?? match[2] ?? match[3] ?? match[4] ?? ''
    const opening = /^(\\\([ \t]*|\\\[\s*|\$\$\s*|\$)/.exec(match[0])?.[0].length ?? 0
    const from = match.index + opening
    const to = from + body.length
    dropMarks(match.index, from)
    walk(from, to)
    dropMarks(to, match.index + match[0].length)
  }
  return swaps

  /** Hides what surrounds a formula, but keeps its line breaks. */
  function dropMarks(from: number, to: number): void {
    for (const part of answer.slice(from, to).matchAll(/[^\n]+/g)) swap(from + part.index, from + part.index + part[0].length, '')
  }

  function walk(from: number, to: number): void {
    let at = from
    while (at < to) {
      const letter = answer[at]
      if (letter === '\\') at = readCommand(at, to)
      else if (letter === '^' || letter === '_') at = readScript(at, to)
      else {
        if (letter === '{' || letter === '}' || letter === '&') swap(at, at + 1, '')
        at++
      }
    }
  }

  function readCommand(at: number, to: number): number {
    COMMAND.lastIndex = at
    const command = COMMAND.exec(answer)
    if (!command) return at + 1
    const name = command[1]
    const after = Math.min(to, at + command[0].length)
    if (name === undefined) {
      const sign = answer[at + 1] ?? ''
      swap(at, after, sign === '\\' || ',;: '.includes(sign) ? ' ' : sign === '!' ? '' : sign)
      return after
    }
    const first = readPart(after, to)
    if (FRACTIONS.has(name)) {
      const second = first && readPart(first.next, to)
      if (first && second) {
        swap(at, first.from, first.isLong ? '(' : '')
        walk(first.from, first.to)
        swap(first.to, second.from, `${first.isLong ? ')' : ''}/${second.isLong ? '(' : ''}`)
        walk(second.from, second.to)
        swap(second.to, second.next, second.isLong ? ')' : '')
        return second.next
      }
    } else if (name === 'sqrt' && first) {
      swap(at, first.from, first.isLong ? '√(' : '√')
      walk(first.from, first.to)
      swap(first.to, first.next, first.isLong ? ')' : '')
      return first.next
    } else if ((name === 'begin' || name === 'end') && first) {
      swap(at, first.next, '')
      return first.next
    }
    const isUnfinished = FRACTIONS.has(name) || name === 'sqrt' || name === 'begin' || name === 'end'
    swap(at, after, SYMBOLS[name] ?? (isUnfinished || DROPPED.has(name) ? '' : name))
    return after
  }

  function readScript(at: number, to: number): number {
    const letters = answer[at] === '^' ? RAISED : LOWERED
    const part = readPart(at + 1, to)
    if (!part) return at + 1
    const text = answer.slice(part.from, part.to)
    if (text === '\\circ') {
      swap(at, part.next, '°')
      return part.next
    }
    if (text && [...text].every((letter) => letters.has(letter))) {
      swap(at, part.next, [...text].map((letter) => letters.get(letter)).join(''))
      return part.next
    }
    if (part.isLong) swap(at + 1, part.from, '(')
    walk(part.isLong ? part.from : at + 1, part.to)
    if (part.isLong) swap(part.to, part.next, ')')
    return part.isLong ? part.next : part.to
  }

  /** Reads what a command applies to: a group in braces, or one character. Null when it has not arrived. */
  function readPart(at: number, to: number): { from: number; to: number; next: number; isLong: boolean } | null {
    let from = at
    while (from < to && answer[from] === ' ') from++
    if (from >= to || answer[from] === '\\' || answer[from] === '\n') return null
    if (answer[from] !== '{') return { from, to: from + 1, next: from + 1, isLong: false }
    let depth = 0
    for (let end = from; end < to; end++) {
      if (answer[end] === '\\') end++
      else if (answer[end] === '{') depth++
      else if (answer[end] === '}' && --depth === 0) {
        return { from: from + 1, to: end, next: end + 1, isLong: NEEDS_BRACKETS.test(answer.slice(from + 1, end).trim()) }
      }
    }
    return null
  }
}
