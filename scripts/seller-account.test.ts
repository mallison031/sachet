import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ensureSeller } from './seller-account.js'

const TEMPLATE = '# Settings\nGATEWAY_SIGNER_SECRET=\nMPP_SECRET_KEY=\nUPSTREAM_MODEL=\nPORT=8787\n'
let folder: string
let envPath: string
const fund = vi.fn<(address: string) => Promise<void>>()
const start = (env: Record<string, string> = {}) =>
  ensureSeller({ envPath, template: TEMPLATE, firstSettings: async () => ({ UPSTREAM_MODEL: 'stand-in' }), fund, log: () => undefined, env, pauseMs: 0 })
const saved = async () => parseEnv(await readFile(envPath, 'utf8'))

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'sachet-seller-'))
  envPath = join(folder, '.env')
  fund.mockReset().mockResolvedValue()
})
afterEach(() => rm(folder, { recursive: true }))

it('leaves no settings behind when the account got no money', async () => {
  fund.mockRejectedValue(new Error('not answering'))
  await expect(start()).rejects.toThrow('not answering')
  expect(fund).toHaveBeenCalledTimes(3)
  await expect(readFile(envPath)).rejects.toThrow('ENOENT')
})

it('saves the keys of the account that got the money, even after a failed try', async () => {
  fund.mockRejectedValueOnce(new Error('busy'))
  const address = await start()
  const settings = await saved()
  expect(Keypair.fromSecret(String(settings['GATEWAY_SIGNER_SECRET'])).publicKey()).toBe(address)
  expect(settings).toMatchObject({ UPSTREAM_MODEL: 'stand-in', PORT: '8787' })
  expect(settings['MPP_SECRET_KEY']).toMatch(/^[0-9a-f]{64}$/)
  expect(fund.mock.calls).toEqual([[address], [address]])
})

it('checks the account again on every later start, and keeps the settings', async () => {
  const address = await start()
  const before = await readFile(envPath, 'utf8')
  fund.mockClear()
  expect(await start()).toBe(address)
  expect(fund).toHaveBeenCalledWith(address)
  expect(await readFile(envPath, 'utf8')).toBe(before)
})

it('uses a key given by the host, and does not copy it into the file', async () => {
  const given = Keypair.random()
  expect(await start({ GATEWAY_SIGNER_SECRET: given.secret() })).toBe(given.publicKey())
  expect((await saved())['GATEWAY_SIGNER_SECRET']).toBe('')
})

it('refuses settings without a key', async () => {
  await writeFile(envPath, TEMPLATE)
  await expect(start()).rejects.toThrow('GATEWAY_SIGNER_SECRET is empty')
  expect(fund).not.toHaveBeenCalled()
})
