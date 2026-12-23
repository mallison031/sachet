import { close, closeWithLatestCommitment, getChannelState } from '@stellar/mpp/channel/server'
import { Address, Keypair, rpc, scValToNative, xdr } from '@stellar/stellar-sdk'
import type { Store } from 'mppx/server'

/**
 * SHA-256 of the vendored contract's wasm, see contracts/one-way-channel/VENDORED.md.
 * A channel running other code could accept vouchers and never pay.
 */
export const CHANNEL_WASM_HASH = 'd6cc3924d6ac0abb1f0847d8b9a844700711a510901c3dba5242a4f65dd7a735'

const NETWORK = 'stellar:testnet'
/** The RPC accepts up to 200 ledger keys per request. */
const KEYS_PER_READ = 200

/** What the chain says about a channel. */
export interface ChannelInfo {
  wasmHash: string
  commitmentPubkey: string
  funder: string
  recipient: string
  asset: string
  depositedBase: bigint
  withdrawnBase: bigint
  refundWaitLedgers: number
  closeStarted: boolean
}

/** What to close a channel with. */
export interface CloseRequest {
  channelId: string
  /** Zero closes an unused channel and refunds the whole deposit. */
  amountBase: bigint
  signatureHex: string
  store: Store.AtomicStore
}

/** The gateway's view of the chain. Tests replace it with a fake. */
export interface Chain {
  /** Returns null when the address is not a channel. */
  readChannel: (channelId: string) => Promise<ChannelInfo | null>
  /** Tells whether a transaction deployed this channel. */
  isDeployment: (txHash: string, channelId: string) => Promise<boolean>
  /** Returns the channels where a close has started. */
  findStartedCloses: (channelIds: string[]) => Promise<string[]>
  /** Closes a channel. Returns the transaction hash, or null when it cannot be found any more. */
  closeChannel: (request: CloseRequest) => Promise<string | null>
}

interface Instance {
  wasmHash: string | null
  values: Map<string, unknown>
}

/** Connects to testnet. The signer receives payments and pays closing fees. */
export function testnetChain(rpcUrl: string, signer: Keypair): Chain {
  const server = new rpc.Server(rpcUrl)
  // Closes share one account, so sending two at once would clash on its sequence number.
  let closeQueue: Promise<unknown> = Promise.resolve()

  const readInstances = async (channelIds: string[]): Promise<Map<string, Instance>> => {
    const found = new Map<string, Instance>()
    for (let start = 0; start < channelIds.length; start += KEYS_PER_READ) {
      const keys = channelIds.slice(start, start + KEYS_PER_READ).map(instanceKey)
      const { entries } = await server.getLedgerEntries(...keys)
      for (const { val } of entries) {
        if (val.type !== 'contractData' || val.contractData.val.type !== 'scvContractInstance') continue
        const { executable, storage } = val.contractData.val.instance
        const values = (storage ?? []).map(({ key, val: value }): [string, unknown] => [
          String(scValToNative(key)),
          scValToNative(value),
        ])
        found.set(Address.fromScAddress(val.contractData.contract).toString(), {
          wasmHash:
            executable.type === 'contractExecutableWasm' ? toHex(executable.wasmHash.toXdr()) : null,
          values: new Map(values),
        })
      }
    }
    return found
  }

  const closeNow = async (request: CloseRequest): Promise<string | null> => {
    const { channelId, amountBase, store } = request
    const shared = { channel: channelId, feePayer: { envelopeSigner: signer }, network: NETWORK, rpcUrl } as const
    if (amountBase > 0n) {
      const hash = await closeWithLatestCommitment({ ...shared, store })
      if (hash) return hash
    }
    const state = await getChannelState({ channel: channelId, network: NETWORK, rpcUrl })
    if (state.closeEffectiveAtLedger !== null) {
      if (state.withdrawn < amountBase) throw new Error('The channel closed without paying in full')
      return findCloseTransaction(server, channelId, state.closeEffectiveAtLedger)
    }
    return close({ ...shared, amount: 0n, signature: Buffer.from(request.signatureHex, 'hex') })
  }

  return {
    async readChannel(channelId) {
      const instance = (await readInstances([channelId])).get(channelId)
      const key = instance?.values.get('CommitmentKey')
      if (!instance?.wasmHash || !(key instanceof Uint8Array)) return null
      if (instance.wasmHash !== CHANNEL_WASM_HASH) return null
      const state = await getChannelState({ channel: channelId, network: NETWORK, rpcUrl })
      return {
        wasmHash: instance.wasmHash,
        commitmentPubkey: toHex(key),
        funder: state.from,
        recipient: state.to,
        asset: state.token,
        depositedBase: state.deposited,
        withdrawnBase: state.withdrawn,
        refundWaitLedgers: state.refundWaitingPeriod,
        closeStarted: state.closeEffectiveAtLedger !== null,
      }
    },
    async isDeployment(txHash, channelId) {
      const result = await server.getTransaction(txHash)
      if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS || !result.returnValue) return false
      return (
        result.returnValue.type === 'scvAddress' &&
        Address.fromScVal(result.returnValue).toString() === channelId
      )
    },
    async findStartedCloses(channelIds) {
      const instances = await readInstances(channelIds)
      return channelIds.filter((id) => instances.get(id)?.values.has('CloseEffectiveAtLedger'))
    },
    closeChannel(request) {
      const result = closeQueue.then(() => closeNow(request))
      closeQueue = result.catch(() => undefined)
      return result
    },
  }
}

/**
 * Finds the transaction that closed a channel, for when its hash was lost in a crash.
 * Searches from the ledger the close took effect, which is never after the payout.
 */
export async function findCloseTransaction(
  server: rpc.Server,
  channelId: string,
  effectiveLedger: number,
): Promise<string | null> {
  const { oldestLedger, latestLedger } = await server.getHealth()
  if (effectiveLedger < oldestLedger || effectiveLedger > latestLedger) return null
  const { events } = await server.getEvents({
    startLedger: effectiveLedger,
    filters: [{ type: 'contract', contractIds: [channelId] }],
  })
  const hashes = new Map(
    events.flatMap(({ topic: [name], txHash }) => (name ? [[scValToNative(name), txHash]] : [])),
  )
  return hashes.get('withdraw') ?? hashes.get('refund') ?? null
}

function instanceKey(channelId: string): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(channelId).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  )
}

function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex')
}
