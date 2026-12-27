import { expect, it } from 'vitest'
import { countChannels, type ChannelEvent } from './channel-count.js'

const open = (channelId: string, from: string, to: string, at = '2026-12-27T10:00:00Z'): ChannelEvent => ({ channelId, at, data: { from, to, amount: 100n, commitment_key: 'k', refund_waiting_period: 720 } })
const withdraw = (channelId: string, amount: bigint): ChannelEvent => ({ channelId, at: '2026-12-27T11:00:00Z', data: { to: 'seller', amount } })

it('counts each channel once, and leaves out other contracts', () => {
  const opened = [
    open('c1', 'a', 'seller', '2026-12-26T09:00:00Z'),
    open('c1', 'a', 'seller', '2026-12-26T09:00:00Z'),
    open('c2', 'b', 'seller'),
    open('c3', 'b', 'other'),
    { channelId: 'shop', at: '2026-12-01T00:00:00Z', data: { from: 'x', amount: 5n } },
  ]
  expect(countChannels(opened, [withdraw('c1', 5n), withdraw('c1', 5n), withdraw('c2', 0n), withdraw('shop', 9n)])).toEqual({
    channels: 3, receivers: 2, payers: 2, paid: 1, from: '2026-12-26T09:00:00Z', to: '2026-12-27T10:00:00Z',
  })
})

it('says nothing happened when nothing did', () => {
  expect(countChannels([], [])).toMatchObject({ channels: 0, paid: 0, from: '' })
})
