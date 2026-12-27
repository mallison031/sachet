import { checkedPieces, checkReceived, parseStatement } from '@sachet/core'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { RECORDED_ANSWER } from './recorded-chat.js'
import { PADDED_PIECES, recordedPieces } from './recorded-pieces.js'

const bill = parseStatement(readFileSync(new URL('../../../docs/sample-statement.json', import.meta.url), 'utf8'))

it('replays exactly what the real bill was for', async () => {
  const pieces = recordedPieces(bill, RECORDED_ANSWER)
  expect(checkReceived(bill, pieces).problems).toEqual([])
  expect(pieces.map(({ text }) => text).join('')).toBe(RECORDED_ANSWER)
  const passed = []
  for await (const piece of checkedPieces(pieces)) passed.push(piece)
  expect(passed).toHaveLength(bill.chunks.length)
})

it('stops the pretend seller at the piece billed as 12 characters', async () => {
  const passed: string[] = []
  await expect(async () => {
    for await (const { text } of checkedPieces(PADDED_PIECES)) passed.push(text)
  }).rejects.toMatchObject({ billed: 12, received: 10 })
  expect(passed).toEqual(['Good day, '])
})
