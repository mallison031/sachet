import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { checkedPieces, countCharacters, countPiece, WrongCountError } from './index.js'

const honest = { units: 10, text: 'Good day. ' }

/** Takes pieces like a buyer would, and records which ones it paid for. */
async function buy(pieces: { units: number; text: string }[]) {
  const paid: string[] = []
  let asked = 0
  const seller = (function* () {
    for (const piece of pieces) {
      asked++
      yield piece
    }
  })()
  let error: unknown
  try {
    for await (const { text } of checkedPieces(seller)) paid.push(text)
  } catch (caught) {
    error = caught
  }
  return { paid, asked, error }
}

it('stops when a seller bills 12 characters for 10, and asks for nothing more', async () => {
  const { paid, asked, error } = await buy([honest, { units: 12, text: 'Good day. ' }, honest])
  expect(error).toBeInstanceOf(WrongCountError)
  expect(error).toMatchObject({ billed: 12, received: 10 })
  expect(paid).toEqual(['Good day. '])
  expect(asked).toBe(2)
})

it('stops on a difference of one, in either direction', async () => {
  for (const units of [9, 11]) expect((await buy([{ ...honest, units }])).error).toMatchObject({ billed: units, received: 10 })
})

it('lets honest pieces through, whatever the language', async () => {
  const texts = ['Ẹ káàárọ̀', 'ありがとう', '🙂👩‍💻', '']
  const { paid, error } = await buy(texts.map((text) => ({ units: countCharacters(text), text })))
  expect(error).toBeUndefined()
  expect(paid).toEqual(texts)
  expect(texts.map(countPiece)).toEqual(texts.map(countCharacters))
})

it('can be copied on its own, because it imports nothing', () => {
  expect(readFileSync(new URL('./piece-check.ts', import.meta.url), 'utf8')).not.toMatch(/^import|require\(/m)
})
