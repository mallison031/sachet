/**
 * Counts the payment channels anyone opened on Stellar testnet, from the events the channel contract
 * announces. Stellar's public server keeps about seven days. Reads only, and spends nothing.
 *
 *   pnpm channels
 */
import { server } from '@sachet/cli/testnet'
import { scValToNative, xdr } from '@stellar/stellar-sdk'
import { countChannels, type ChannelEvent } from './channel-count.js'

const DAYS_KEPT_LEDGERS = 120_000
/** Ranges read at the same time. */
const SLICES = 6
const PAGE = 1000

/** Reads one kind of event from `from` up to, but not including, `to`. */
async function readEvents(name: string, from: number, to: number): Promise<ChannelEvent[]> {
  const filters = [{ type: 'contract' as const, topics: [[xdr.ScVal.scvSymbol(name).toXDR('base64')]] }]
  const found: ChannelEvent[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await server.getEvents(cursor ? { filters, cursor, limit: PAGE } : { filters, startLedger: from, limit: PAGE })
    for (const { ledger, contractId, ledgerClosedAt, value } of page.events) {
      if (ledger >= to) return found
      const data = scValToNative(value) as unknown
      if (contractId && data && typeof data === 'object') found.push({ channelId: String(contractId), at: ledgerClosedAt, data: data as Record<string, unknown> })
    }
    // The cursor starts with the ledger, in the upper half of a 64-bit number.
    const reached = Number(BigInt(page.cursor.split('-')[0] ?? 0) >> 32n)
    if (page.cursor === cursor || reached >= to) return found
    cursor = page.cursor
  }
}

const { latestLedger, oldestLedger } = await server.getHealth()
const first = Math.max(oldestLedger + 50, latestLedger - DAYS_KEPT_LEDGERS)
const step = Math.ceil((latestLedger - first) / SLICES)
const read = async (name: string) =>
  (await Promise.all(Array.from({ length: SLICES }, (_, index) => readEvents(name, first + index * step, Math.min(latestLedger, first + (index + 1) * step))))).flat()

const { channels, receivers, payers, paid, from, to } = countChannels(...(await Promise.all([read('open'), read('withdraw')])))
const say = (count: number) => count.toLocaleString('en')
console.log(`One-way payment channels opened on Stellar testnet, ${from.slice(0, 16)} to ${to.slice(0, 16)} UTC
  ${say(channels)} channels
  ${say(receivers)} accounts they were opened to
  ${say(payers)} accounts that opened them
  ${say(paid)} where the receiver was paid
Anyone can open a channel on testnet, so many of these are probably tests and automated runs.`)
