import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildStatement, commitmentBytes, serializeStatement, type CloseRecord } from '@sachet/core'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { afterAll, expect, it } from 'vitest'
import { EXIT, runVerify } from './verify.js'

const signer = Keypair.random()
const channelId = StrKey.encodeContract(Buffer.alloc(32, 7))
const asset = StrKey.encodeContract(Buffer.alloc(32, 8))
const [funder, recipient] = [Keypair.random().publicKey(), Keypair.random().publicKey()]
const at = '2026-12-23T09:00:00.000Z'
const signatureHex = Buffer.from(signer.sign(commitmentBytes(channelId, 16n))).toString('hex')
const good = serializeStatement(
  buildStatement({
    session: {
      id: 'test',
      channelId,
      funder,
      recipient,
      commitmentPubkey: Buffer.from(signer.rawPublicKey()).toString('hex'),
      asset,
      depositBase: 100n,
      priceList: { model: 'test', pricePer1kUnitsBase: 1000n, unitDefinition: 'one piece' },
      chunkUnits: 16,
      openedTx: '11'.repeat(32),
      createdAt: at,
    },
    chunks: [{ seq: 1, units: 16, textSha256: 'ab'.repeat(32), priceBase: 16n, cumulativeBase: 16n }],
    vouchers: [{ seq: 1, cumulativeBase: 16n, signatureHex, receivedAt: at }],
    closeTxHash: '22'.repeat(32),
    generatedAt: at,
  }),
)
const close: CloseRecord = {
  successful: true,
  channelId,
  amountBase: 16n,
  signatureHex,
  transfers: [
    { from: channelId, to: recipient, asset, amountBase: 16n },
    { from: channelId, to: funder, asset, amountBase: 84n },
  ],
}

const folder = await mkdtemp(join(tmpdir(), 'sachet-'))
afterAll(() => rm(folder, { recursive: true }))

async function verifyText(text: string, readClose = async (): Promise<CloseRecord | null> => close) {
  const path = join(folder, 'statement.json')
  await writeFile(path, text)
  const lines: string[] = []
  return { code: await runVerify(path, readClose, (line) => lines.push(line)), lines }
}

it('exits 0 for a good statement', async () => {
  const { code, lines } = await verifyText(good)
  expect(code).toBe(EXIT.pass)
  // This one has no signed price list, like bills from before 25 Dec 2026.
  expect(lines.at(-1)).toContain('the prices are not proven')
})

it('exits 1 for a tampered statement and says what is wrong', async () => {
  const { code, lines } = await verifyText(good.replace('"units": 16,', '"units": 15,'))
  expect(code).toBe(EXIT.fail)
  expect(lines.join('\n')).toContain('Chunk 1 costs 16, expected 15')
})

it('exits 1 for a file that is not a statement', async () => {
  expect((await verifyText('{}')).code).toBe(EXIT.fail)
  expect((await verifyText('not json')).code).toBe(EXIT.fail)
})

it('exits 2 when the chain cannot be reached, instead of passing or failing', async () => {
  const offline = async () => Promise.reject(new Error('offline'))
  expect((await verifyText(good, offline)).code).toBe(EXIT.unchecked)
})
