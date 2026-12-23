import { readFile } from 'node:fs/promises'
import { Asset, Networks } from '@stellar/stellar-sdk'
import { expect, it } from 'vitest'
import { parseCloseOperations, patiently } from './horizon.js'

// Saved Horizon response for the spike's real close. See docs/EVIDENCE.md.
const page = JSON.parse(
  await readFile(new URL('../test-data/close-operations.json', import.meta.url), 'utf8'),
) as { _embedded: { records: { type: string }[] } }

it('reads the real closing transaction', () => {
  const channel = 'CCLLD3AZRX2U6QIQYSTF22WL7ZFAO2BU76KDYPTU6DVZHSNWWNO7K4BX'
  const asset = Asset.native().contractId(Networks.TESTNET)
  const close = parseCloseOperations(page)
  expect(close).toMatchObject({ successful: true, channelId: channel, amountBase: 250_000n })
  expect(close?.signatureHex).toHaveLength(128)
  expect(close?.transfers).toMatchObject([
    { from: channel, asset, amountBase: 250_000n },
    { from: channel, asset, amountBase: 9_750_000n },
  ])
})

it('returns null for a transaction that is not a channel close', () => {
  const other = structuredClone(page)
  other._embedded.records[0]!.type = 'payment'
  expect(parseCloseOperations(other)).toBeNull()
})

it('waits for a close that Horizon has not recorded yet, but not forever', async () => {
  let reads = 0
  const record = { successful: true, channelId: 'C', amountBase: 1n, signatureHex: '', transfers: [] }
  const late = async () => (++reads < 3 ? null : record)
  expect(await patiently(late, 5, 1)('hash')).toBe(record)
  expect(await patiently(async () => null, 2, 1)('hash')).toBeNull()
})
