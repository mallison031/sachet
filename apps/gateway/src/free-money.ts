import { ApiError } from './errors.js'

const FRIENDBOT_URL = 'https://friendbot.stellar.org'
const TIMEOUT_MS = 25_000

/**
 * Asks Stellar's free test money service to fund a buyer's wallet, for buyers whose own network cannot reach it.
 * A wallet that already has its test money counts as done.
 */
export async function giveTestMoney(address: string): Promise<void> {
  const response = await fetch(`${FRIENDBOT_URL}/?addr=${address}`, { signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null)
  if (response?.ok) return
  const body = (await response?.json().catch(() => null)) as { detail?: unknown } | null | undefined
  if (response?.status === 400 && String(body?.detail).includes('already funded')) return
  throw new ApiError(503, 'no_test_money', 'Stellar’s free test money service is not answering. Nothing was paid. Wait a minute, then try again.')
}
