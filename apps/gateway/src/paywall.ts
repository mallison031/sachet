import { Credential } from 'mppx'
import { Mppx, type Store } from 'mppx/server'
import { stellar } from '@stellar/mpp/channel/server'
import { StrKey } from '@stellar/stellar-sdk'
import type { StatementSession } from '@sachet/core'

/** Runs the SDK's 402 flow for one session's channel. */
export type Paywall = ReturnType<typeof createPaywall>

/** Settings for {@link createPaywall}. */
export interface PaywallOptions {
  session: StatementSession
  store: Store.AtomicStore
  challengeSecret: string
  rpcUrl: string
}

/**
 * Builds the paywall for one channel. The SDK ties each instance to one channel.
 * It skips the SDK's per-voucher chain read, which took over a second in
 * docs/LATENCY.md. The gateway looks for started closes in the background instead.
 */
export function createPaywall({ session, store, challengeSecret, rpcUrl }: PaywallOptions) {
  const mppx = Mppx.create({
    secretKey: challengeSecret,
    realm: 'sachet',
    methods: [
      stellar.channel({
        channel: session.channelId,
        commitmentKey: StrKey.encodeEd25519PublicKey(Buffer.from(session.commitmentPubkey, 'hex')),
        recipient: session.recipient,
        currency: session.asset,
        store,
        rpcUrl,
        network: 'stellar:testnet',
        decimals: 0,
        checkOnChainState: false,
      }),
    ],
  })
  return (request: Request, priceBase: bigint) =>
    mppx.channel({ amount: `${priceBase}`, channel: session.channelId })(request)
}

/** Returns the cumulative amount of the voucher in a request, or null when there is none to read. */
export function readVoucherAmount(request: Request): bigint | null {
  try {
    const { payload } = Credential.fromRequest<{ amount?: unknown }>(request)
    return typeof payload.amount === 'string' && /^\d{1,39}$/.test(payload.amount)
      ? BigInt(payload.amount)
      : null
  } catch {
    return null
  }
}
