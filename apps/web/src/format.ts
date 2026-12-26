import { plainFormulas, type Swap } from './math.js'

/** A run of an answer with one look. `start` and `end` are positions in the whole answer. */
export interface Run {
  start: number
  end: number
  look?: 'bold' | 'italic' | 'code'
  /** Shown in place of the answer's own text, for a sign in a formula. */
  text?: string
}

/** One block of an answer, ready to show. */
export type Block =
  | { kind: 'text' | 'heading' | 'code'; runs: Run[] }
  | { kind: 'list'; items: { marker: string; depth: number; runs: Run[] }[] }
  | { kind: 'table'; hasHeader: boolean; rows: Run[][][] }

const HEADING = /^#{1,6}\s+/
const ITEM = /^(\s*)([-*•]|\d+[.)])\s+/
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/
const FORMULA_EDGE = /^\s*(\\[[\]]|\$\$)\s*$/
const TABLE_ROW = /^\s*\|/
const TABLE_RULE = /^[\s:|-]+$/
const INDENT = 2
// Marks must hug their words and stand apart from others, so sums like 2*3*4 stay as they are.
const MARKS = /(?<!\w)\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\w)|(?<![\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\w*])|`([^`]+)`|<br\s*\/?>/g

/**
 * Reads the few Markdown marks that models use most, and shows formulas in plain text. Anything else stays as plain text.
 * It returns positions, not text, so the page can still show which payment bought each part.
 */
export function formatAnswer(answer: string): Block[] {
  const blocks: Block[] = []
  const swaps = plainFormulas(answer)
  let inCode = false
  let isNew = true
  let start = 0
  for (const line of answer.split('\n')) {
    const end = start + line.length
    const last = isNew ? undefined : blocks.at(-1)
    isNew = false
    if (line.trimStart().startsWith('```')) {
      inCode = !inCode
      isNew = true
    } else if (inCode) {
      if (last?.kind === 'code') last.runs.push({ start: start - 1, end })
      else blocks.push({ kind: 'code', runs: [{ start, end }] })
    } else if (!line.trim() || RULE.test(line) || FORMULA_EDGE.test(line)) {
      isNew = true
    } else if (TABLE_ROW.test(line)) {
      const table = last?.kind === 'table' ? last : null
      if (table && TABLE_RULE.test(line)) table.hasHeader ||= table.rows.length === 1
      else if (table) table.rows.push(readCells(line, start))
      else blocks.push({ kind: 'table', hasHeader: false, rows: [readCells(line, start)] })
    } else {
      const heading = HEADING.exec(line)
      const item = ITEM.exec(line)
      if (heading) {
        blocks.push({ kind: 'heading', runs: readRuns(answer, swaps, start + heading[0].length, end) })
        isNew = true
      } else if (item) {
        const [mark, indent = '', sign = ''] = item
        const entry = {
          marker: /\d/.test(sign) ? sign : '•',
          depth: Math.floor(indent.length / INDENT),
          runs: readRuns(answer, swaps, start + mark.length, end),
        }
        if (last?.kind === 'list') last.items.push(entry)
        else blocks.push({ kind: 'list', items: [entry] })
      } else if (last?.kind === 'text') {
        last.runs.push({ start: start - 1, end: start }, ...readRuns(answer, swaps, start, end))
      } else {
        blocks.push({ kind: 'text', runs: readRuns(answer, swaps, start, end) })
      }
    }
    start = end + 1
  }
  return blocks

  function readCells(line: string, lineStart: number): Run[][] {
    const cells: Run[][] = []
    let from = line.indexOf('|') + 1
    while (from < line.length) {
      const bar = line.indexOf('|', from)
      const to = bar === -1 ? line.length : bar
      const cell = line.slice(from, to)
      if (bar !== -1 || cell.trim()) {
        const first = from + cell.length - cell.trimStart().length
        cells.push(readRuns(answer, swaps, lineStart + first, lineStart + Math.max(first, from + cell.trimEnd().length)))
      }
      from = to + 1
    }
    return cells
  }
}

function readRuns(answer: string, swaps: Swap[], start: number, end: number): Run[] {
  const runs: Run[] = []
  let at = start
  const add = (run: Run) => {
    let from = run.start
    for (const swap of run.look === 'code' ? [] : swaps) {
      if (swap.start < from || swap.end > run.end) continue
      if (swap.start > from) runs.push({ ...run, start: from, end: swap.start })
      if (swap.text) runs.push({ ...run, ...swap })
      from = swap.end
    }
    if (run.end > from) runs.push({ ...run, start: from })
  }
  for (const match of answer.slice(start, end).matchAll(MARKS)) {
    const from = start + match.index
    const to = from + match[0].length
    add({ start: at, end: from })
    if (match[1] !== undefined) add({ start: from + 2, end: to - 2, look: 'bold' })
    else if (match[2] !== undefined) add({ start: from + 1, end: to - 1, look: 'italic' })
    else if (match[3] !== undefined) add({ start: from + 1, end: to - 1, look: 'code' })
    at = to
  }
  add({ start: at, end })
  return runs
}
