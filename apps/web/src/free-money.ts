import { fundIfMissing } from '@sachet/cli/testnet'

const TIMEOUT_MS = 30_000

/**
 * Gets free test money for a test wallet. Some networks cannot reach Stellar's service,
 * so if that fails, the Sachet server asks for the money instead.
 */
export async function getTestMoney(address: string): Promise<void> {
  try {
    await fundIfMissing(address)
  } catch (error) {
    const response = await fetch(`${window.location.origin}/v1/test-money`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null)
    if (!response?.ok) throw error
  }
}
