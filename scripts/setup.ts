/**
 * Prepares a testnet gateway: writes .env with new keys, funds the gateway's
 * account from friendbot, and uploads the channel contract if testnet lacks it.
 * Safe to run again. Never overwrites .env and never prints a secret.
 *
 *   pnpm setup:testnet
 */
import { createHash, randomBytes } from 'node:crypto'
import { access, readFile, writeFile } from 'node:fs/promises'
import { Keypair, Operation, xdr } from '@stellar/stellar-sdk'
import * as testnet from '@sachet/cli/testnet'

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

async function writeEnv(): Promise<void> {
  const exists = await access(ENV_PATH).then(
    () => true,
    () => false,
  )
  if (exists) return console.log(`${ENV_PATH} exists, keeping it`)
  const values: Record<string, string> = {
    ...STAND_IN,
    ...(await nairaRate()),
    GATEWAY_SIGNER_SECRET: Keypair.random().secret(),
    MPP_SECRET_KEY: randomBytes(32).toString('hex'),
  }
  const template = await readFile('.env.example', 'utf8')
  const lines = template.split('\n').map((line) => {
    const name = line.split('=')[0] ?? ''
    return name in values ? `${name}=${values[name]}` : line
  })
  await writeFile(ENV_PATH, lines.join('\n'), { mode: 0o600, flag: 'wx' })
  console.log(`Wrote ${ENV_PATH} with new keys and the stand-in model`)
}

async function main(): Promise<void> {
  await testnet.assertTestnet()
  await writeEnv()
  process.loadEnvFile(ENV_PATH)
  const secret = process.env['GATEWAY_SIGNER_SECRET']
  if (!secret) throw new Error('GATEWAY_SIGNER_SECRET is empty')
  const signer = Keypair.fromSecret(secret)
  await testnet.fundIfMissing(signer.publicKey())
  console.log(`Gateway account ${signer.publicKey()} is funded`)

  const wasm = await readFile(WASM_PATH)
  const hash = createHash('sha256').update(wasm).digest()
  const key = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash }))
  const { entries } = await testnet.server.getLedgerEntries(key)
  if (entries.length === 0) await testnet.submit(Operation.uploadContractWasm({ wasm }), signer)
  console.log(`Channel contract ${hash.toString('hex').slice(0, 8)} is on testnet`)
}

await main()
