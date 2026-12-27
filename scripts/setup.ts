/**
 * Prepares a testnet gateway: gives its account free test money, writes .env with new keys
 * the first time, and uploads the channel contract if testnet lacks it.
 * Safe to run again. Never overwrites .env and never prints a secret.
 *
 *   pnpm setup:testnet
 */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Keypair, Operation, xdr } from '@stellar/stellar-sdk'
import * as testnet from '@sachet/cli/testnet'
import { ensureSeller } from './seller-account.js'

const ENV_PATH = process.env['ENV_FILE'] || '.env'
const WASM_PATH = 'contracts/channel.wasm'
const PRICE_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=ngn'
/** `pnpm stub-model` listens here. */
const STAND_IN = { UPSTREAM_BASE_URL: 'http://localhost:11435/v1', UPSTREAM_MODEL: 'stand-in' }

/** Looks up a naira price for display. Returns nothing when the price service does not answer. */
async function nairaRate(): Promise<Record<string, string>> {
  try {
    const response = await fetch(PRICE_URL, { signal: AbortSignal.timeout(10_000) })
    const body = (await response.json()) as { stellar?: { ngn?: unknown } }
    const rate = body.stellar?.ngn
    if (typeof rate !== 'number' || !(rate > 0)) return {}
    return { NGN_PER_TOKEN: String(rate), NGN_RATE_DATE: new Date().toISOString().slice(0, 10) }
  } catch {
    return {}
  }
}

async function main(): Promise<void> {
  await testnet.assertTestnet()
  const address = await ensureSeller({
    envPath: ENV_PATH,
    template: await readFile('.env.example', 'utf8'),
    firstSettings: async () => ({ ...STAND_IN, ...(await nairaRate()) }),
    fund: testnet.fundIfMissing,
    log: console.log,
    env: process.env,
  })
  console.log(`Gateway account ${address} has test money`)
  // On a server the gateway starts in this same process and reads these.
  process.loadEnvFile(ENV_PATH)

  const wasm = await readFile(WASM_PATH)
  const hash = createHash('sha256').update(wasm).digest()
  const key = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash }))
  const { entries } = await testnet.server.getLedgerEntries(key)
  if (entries.length === 0) {
    await testnet.submit(Operation.uploadContractWasm({ wasm }), Keypair.fromSecret(process.env['GATEWAY_SIGNER_SECRET'] ?? ''))
  }
  console.log(`Channel contract ${hash.toString('hex').slice(0, 8)} is on testnet`)
}

try {
  await main()
} catch (error) {
  const message = error instanceof Error ? error.message : 'Something went wrong.'
  const isOffline = /fetch failed|network error|ENOTFOUND|ECONN|ETIMEDOUT/i.test(message)
  console.error(`Setup stopped. ${isOffline ? 'Stellar’s test network is not answering. Check your internet connection, then try again.' : message}`)
  process.exit(1)
}
