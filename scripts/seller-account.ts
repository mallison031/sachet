import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { parseEnv } from 'node:util'
import { Keypair } from '@stellar/stellar-sdk'

const FUNDING_TRIES = 3

/** What {@link ensureSeller} needs from outside. */
export interface SellerSetup {
  envPath: string
  /** The settings file to fill in the first time. */
  template: string
  /** Settings to fill in the first time, besides the keys. */
  firstSettings: () => Promise<Record<string, string>>
  /** Gives an account free test money unless it already exists. */
  fund: (address: string) => Promise<void>
  log: (message: string) => void
  /** Settings given by the host, which win over the file. */
  env: Record<string, string | undefined>
  pauseMs?: number
}

/**
 * Makes sure the seller has keys, and an account that exists on Stellar. Returns its address.
 * New keys are saved only once their account has money. Otherwise a failed first start would leave
 * settings behind for a seller that cannot pay to close a session. Existing settings are never changed.
 */
export async function ensureSeller(setup: SellerSetup): Promise<string> {
  const { envPath, template, firstSettings, log, env } = setup
  const saved = await readFile(envPath, 'utf8').then(parseEnv, () => null)
  const secret = env['GATEWAY_SIGNER_SECRET'] || saved?.['GATEWAY_SIGNER_SECRET']
  if (saved && !secret) throw new Error('GATEWAY_SIGNER_SECRET is empty')
  const seller = secret ? Keypair.fromSecret(secret) : Keypair.random()
  const address = seller.publicKey()
  await fundWithRetries(address, setup)
  if (saved) return address

  const values: Record<string, string> = {
    ...(await firstSettings()),
    // A key the host gave stays with the host.
    GATEWAY_SIGNER_SECRET: secret ? '' : seller.secret(),
    MPP_SECRET_KEY: randomBytes(32).toString('hex'),
  }
  const lines = template.split('\n').map((line) => {
    const name = line.split('=')[0] ?? ''
    return name in values ? `${name}=${values[name]}` : line
  })
  await writeFile(envPath, lines.join('\n'), { mode: 0o600, flag: 'wx' })
  log(`Wrote ${envPath} with new keys`)
  return address
}

async function fundWithRetries(address: string, { fund, log, pauseMs = 3000 }: SellerSetup): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fund(address)
    } catch (error) {
      if (attempt === FUNDING_TRIES) throw error
      log(`No test money yet. Trying again (${attempt + 1} of ${FUNDING_TRIES}).`)
      await wait(pauseMs)
    }
  }
}
