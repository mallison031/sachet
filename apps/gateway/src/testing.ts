import type { AddressInfo } from 'node:net'
import { CHANNEL_WASM_HASH, commitmentBytes, signPiece, termsBytes, UNIT_DEFINITION, type CloseRecord, type PieceLine } from '@sachet/core'
import { stellar } from '@stellar/mpp/channel/client'
import { Keypair, StrKey, rpc, xdr } from '@stellar/stellar-sdk'
import { Mppx } from 'mppx/client'
import { vi } from 'vitest'
import { type Chain, type ChannelInfo, type CloseRequest } from './channel.js'
import { loadConfig, type Config } from './config.js'
import { createApp } from './server.js'
import { SessionService, type Dependencies } from './sessions.js'
import { GatewayStore } from './store.js'
import type { Upstream } from './upstream.js'

export const channelId = StrKey.encodeContract(Buffer.alloc(32, 7))
export const buyer = Keypair.random()
export const CLOSE_TX = 'cc'.repeat(32)
const signer = Keypair.random()

export const sign = (amount: bigint, key = buyer) =>
  Buffer.from(key.sign(commitmentBytes(channelId, amount))).toString('hex')

const OPENED_TX = 'aa'.repeat(32)

/** What an honest buyer sends to a gateway with these prices. */
function registrationFor(prices: Pick<Config, 'CHUNK_UNITS' | 'PRICE_PER_1K_UNITS_BASE' | 'OPENING_FEE_BASE' | 'UPSTREAM_MODEL'>) {
  const terms = termsBytes({
    channelId,
    openedTx: OPENED_TX,
    chunkUnits: prices.CHUNK_UNITS,
    priceList: {
      model: prices.UPSTREAM_MODEL,
      pricePer1kUnitsBase: prices.PRICE_PER_1K_UNITS_BASE,
      openingFeeBase: prices.OPENING_FEE_BASE,
      unitDefinition: UNIT_DEFINITION,
    },
  })
  return {
    channelId,
    openedTx: OPENED_TX,
    zeroSignatureHex: sign(0n),
    termsSignatureHex: Buffer.from(buyer.sign(terms)).toString('hex'),
  }
}

/** Signs a piece as the test gateway does, for tests where the seller lies and signs the lie. */
export const signAsSeller = (line: PieceLine) => signPiece(signer, channelId, UNIT_DEFINITION, line)

/** What the test gateway offers unless a test changes it. */
export const TERMS = { model: 'fake', chunkUnits: 4, pricePer1kUnitsBase: 1000n, recipient: signer.publicKey() }

/** Fits a gateway with the default test prices. */
export const registration = registrationFor({
  CHUNK_UNITS: TERMS.chunkUnits,
  PRICE_PER_1K_UNITS_BASE: TERMS.pricePer1kUnitsBase,
  OPENING_FEE_BASE: 0n,
  UPSTREAM_MODEL: TERMS.model,
})

/** A chain that exists only in memory. */
export class FakeChain implements Chain {
  info: ChannelInfo
  closes: CloseRequest[] = []
  closeStarted = false
  failNextClose = false

  constructor(asset: string) {
    this.info = {
      wasmHash: CHANNEL_WASM_HASH,
      commitmentPubkey: Buffer.from(buyer.rawPublicKey()).toString('hex'),
      funder: Keypair.random().publicKey(),
      recipient: signer.publicKey(),
      asset,
      depositedBase: 1000n,
      withdrawnBase: 0n,
      refundWaitLedgers: 17_280,
      closeStarted: false,
    }
  }

  readChannel = async (id: string) => (id === channelId ? this.info : null)
  isDeployment = async (txHash: string) => txHash === registration.openedTx
  findStartedCloses = async (ids: string[]) => (this.closeStarted ? ids : [])
  closeChannel = async (request: CloseRequest) => {
    if (this.failNextClose) {
      this.failNextClose = false
      throw new Error('network down')
    }
    this.closes.push(request)
    return CLOSE_TX
  }

  /** What Horizon would report for the last close. */
  closeRecord(): CloseRecord {
    const { amountBase, signatureHex } = this.closes.at(-1) as CloseRequest
    const { recipient, funder, asset, depositedBase } = this.info
    return {
      successful: true,
      channelId,
      amountBase,
      signatureHex,
      transfers: [
        { from: channelId, to: recipient, asset, amountBase },
        { from: channelId, to: funder, asset, amountBase: depositedBase - amountBase },
      ],
    }
  }
}

/** A model that answers with the given pieces. */
export const fixedModel = (pieces: string[]): Upstream =>
  async function* () {
    yield* pieces
    return undefined
  }

/** Fakes the one chain read the payment SDK makes: the channel's commitment key. */
export function stubCommitmentKeyRead(): void {
  const storage = [
    {
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('CommitmentKey')]),
      val: xdr.ScVal.scvBytes(buyer.rawPublicKey()),
    },
  ]
  const val = {
    type: 'contractData',
    contractData: { val: { type: 'scvContractInstance', instance: { storage } } },
  }
  vi.spyOn(rpc.Server.prototype, 'getLedgerEntries').mockResolvedValue({
    entries: [{ val }],
    latestLedger: 1,
  } as unknown as rpc.Api.GetLedgerEntriesResponse)
}

export interface GatewayOptions {
  env?: Record<string, string>
  upstream?: Upstream
  chain?: FakeChain
  path?: string
  /** Called each time the seller signs a piece. */
  onSign?: () => void
}

/** Starts a real HTTP gateway. Prices are 1 base unit per piece, 4 pieces per chunk, no opening charge. */
export async function startGateway(options: GatewayOptions = {}) {
  const config = loadConfig({
    GATEWAY_SIGNER_SECRET: signer.secret(),
    MPP_SECRET_KEY: 'test-only-value-that-is-long-enough',
    UPSTREAM_MODEL: 'fake',
    CHUNK_UNITS: '4',
    PRICE_PER_1K_UNITS_BASE: '1000',
    OPENING_FEE_BASE: '0',
    ...options.env,
  })
  const store = new GatewayStore(options.path ?? ':memory:')
  const chain = options.chain ?? new FakeChain(config.CHANNEL_ASSET)
  const logs: string[] = []
  const deps: Dependencies = {
    config,
    store,
    chain,
    upstream: options.upstream ?? fixedModel(['a', 'b', 'c', 'd', 'e', 'f']),
    recipient: signer.publicKey(),
    signPiece: (...piece) => {
      options.onSign?.()
      return signPiece(signer, ...piece)
    },
    log: (message) => logs.push(message),
  }
  const sessions = new SessionService(deps)
  const server = createApp(deps, sessions).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const url = `${root}/v1`

  const payer = Mppx.create({
    polyfill: false,
    maxPaymentRetries: 1,
    methods: [
      stellar.channel({ commitmentKey: buyer, allowedChannels: [channelId], network: 'stellar:testnet' }),
    ],
  })
  const post = (path: string, body: unknown = {}) =>
    fetch(`${url}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })

  return {
    chain,
    store,
    sessions,
    logs,
    root,
    url,
    post,
    payer,
    register: async () => ((await (await post('/sessions', registrationFor(config))).json()) as { id: string }).id,
    say: (id: string, content = 'hello') =>
      post(`/sessions/${id}/chat`, { messages: [{ role: 'user', content }] }),
    buy: (id: string) => payer.fetch(`${url}/sessions/${id}/chunk`, { method: 'POST' }),
    stop: async () => {
      sessions.stop()
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
      store.close()
    },
  }
}
