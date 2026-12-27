/** Something a payment channel announced on Stellar. */
export interface ChannelEvent {
  channelId: string
  at: string
  data: Record<string, unknown>
}

/** How much payment channels were used in a period. */
export interface ChannelCount {
  channels: number
  /** Accounts that channels were opened to. */
  receivers: number
  /** Accounts that opened channels. */
  payers: number
  /** Channels where the receiver took money out. */
  paid: number
  from: string
  to: string
}

/**
 * Counts one-way channels from their public events. Only this contract announces an opening with both
 * a commitment key and a refund wait, so other contracts are left out. Repeated events count once.
 */
export function countChannels(opened: ChannelEvent[], withdrawn: ChannelEvent[]): ChannelCount {
  const channels = new Map(opened.filter(({ data }) => 'commitment_key' in data && 'refund_waiting_period' in data).map((event) => [event.channelId, event]))
  const all = [...channels.values()]
  const paid = new Set(withdrawn.filter(({ channelId, data }) => channels.has(channelId) && Number(data['amount']) > 0).map(({ channelId }) => channelId))
  const times = all.map(({ at }) => at).sort()
  return {
    channels: all.length,
    receivers: new Set(all.map(({ data }) => String(data['to']))).size,
    payers: new Set(all.map(({ data }) => String(data['from']))).size,
    paid: paid.size,
    from: times[0] ?? '',
    to: times.at(-1) ?? '',
  }
}
