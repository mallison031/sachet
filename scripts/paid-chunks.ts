import type { Keypair } from '@stellar/stellar-sdk'
import { stellar as payerMethods } from '@stellar/mpp/channel/client'
import { getLatestCommitment, stellar as serverMethods } from '@stellar/mpp/channel/server'
import { Credential } from 'mppx'
import { Mppx as PayerMppx } from 'mppx/client'
import { Mppx as ServerMppx, Store as MppStore, type Store } from 'mppx/server'

const NETWORK = 'stellar:testnet'

/** A fetch-style handler that releases one chunk per accepted voucher. */
export type ChunkHandler = (request: Request) => Promise<Response>

/** Settings for {@link createChunkHandler}. Amounts are in base units. */
export interface ChunkHandlerOptions {
  channel: string
  /** Public half of the commitment key, as a G... address. */
  commitmentKey: string
  recipient: string
  /** Token contract the channel must hold. */
  currency: string
  priceBase: bigint
  store: Store.AtomicStore
  /** Signs the server's 402 challenges. */
  challengeSecret: string
  /** Reads channel state from the chain for every voucher when true. */
  checkOnChainState: boolean
}

/**
 * Builds the server side of the paid-chunk loop on the SDK's 402 flow.
 * The SDK accepts overpayment, so this rejects any voucher that is not exactly
 * the previous cumulative amount plus the price.
 */
export function createChunkHandler(options: ChunkHandlerOptions): ChunkHandler {
  const { channel, commitmentKey, recipient, currency, priceBase, store } = options
  const mppx = ServerMppx.create({
    secretKey: options.challengeSecret,
    realm: 'sachet.spike',
    methods: [
      serverMethods.channel({
        channel,
        commitmentKey,
        recipient,
        currency,
        store,
        network: NETWORK,
        decimals: 0,
        checkOnChainState: options.checkOnChainState,
      }),
    ],
  })

  return async (request) => {
    if (request.headers.has('authorization')) {
      const paid = readVoucherAmount(request)
      const previous = (await getLatestCommitment({ store, channel }))?.amount ?? 0n
      const expected = previous + priceBase
      if (paid !== expected) {
        return Response.json(
          { code: 'voucher_amount_mismatch', message: `Expected a cumulative amount of ${expected}.` },
          { status: 400 },
        )
      }
    }
    const result = await mppx.channel({ amount: priceBase.toString(), channel })(request)
    if (result.status === 402) return result.challenge
    return result.withReceipt(Response.json({ chunk: 'paid text' }))
  }
}

/** Returns the voucher's cumulative amount, or null when it cannot be read. */
function readVoucherAmount(request: Request): bigint | null {
  try {
    const { payload } = Credential.fromRequest<{ amount?: unknown }>(request)
    return typeof payload.amount === 'string' && /^\d+$/.test(payload.amount)
      ? BigInt(payload.amount)
      : null
  } catch {
    return null
  }
}

/** Client side of the loop. */
export interface Payer {
  /** Requests a chunk and pays for it. */
  buyChunk: () => Promise<Response>
  /** Signs a voucher for any cumulative amount without sending it. */
  signVoucher: (cumulativeBase: bigint) => Promise<string>
  /** Sends an already signed voucher. */
  sendVoucher: (credential: string) => Promise<Response>
}

/**
 * Creates a payer that signs only for the given channel on testnet.
 * Payers that share a channel must share `store`, which holds the signed total.
 */
export function createPayer(
  handler: ChunkHandler,
  channel: string,
  commitmentKey: Keypair,
  store: Store.Store = MppStore.memory(),
): Payer {
  const url = 'http://sachet.spike/chunk'
  const mppx = PayerMppx.create({
    polyfill: false,
    maxPaymentRetries: 1,
    fetch: (input, init) => handler(new Request(input, init)),
    methods: [
      payerMethods.channel({ commitmentKey, allowedChannels: [channel], network: NETWORK, store }),
    ],
  })
  return {
    buyChunk: () => mppx.fetch(url),
    signVoucher: async (cumulativeBase) =>
      mppx.createCredential(await handler(new Request(url)), {
        cumulativeAmount: cumulativeBase.toString(),
      }),
    sendVoucher: (credential) =>
      handler(new Request(url, { headers: { authorization: credential } })),
  }
}

/** Middle value of a list. Averages the two middle values when the count is even. */
export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error('median needs at least one value')
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const upper = sorted[middle] as number
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] as number) + upper) / 2
}
