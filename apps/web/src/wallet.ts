import { type Signer } from '@sachet/cli/testnet'
import { Networks, StrKey } from '@stellar/stellar-sdk'

/** Wallets a buyer can connect. */
export type WalletId = 'varial' | 'albedo'

/** A connected wallet. Holds no secret. */
export interface WalletRef {
  id: WalletId
  address: string
}

/** Waits for the buyer to answer in their wallet. `needsClick` is for wallets that open a window. */
export type Approve = <T>(wallet: string, needsClick: boolean, ask: () => Promise<T>) => Promise<T>

interface Wallet {
  name: string
  about: string
  /** Browsers block a new window unless it follows a click at once. */
  opensWindow: boolean
  connect: () => Promise<string>
  sign: (transactionXdr: string, address: string) => Promise<string>
}

const loadVarial = () => import('@stellar/varial-sdk')
// Albedo is typed as a CommonJS module, so its default export sits one level deeper.
const loadAlbedo = async () => (await import('@albedo-link/intent')).default.default

/** What each wallet is called and how to talk to it. All of them are asked for testnet only. */
export const WALLETS: Record<WalletId, Wallet> = {
  varial: {
    name: 'Varial',
    about: 'Browser extension, was Freighter',
    opensWindow: false,
    async connect() {
      const api = await loadVarial()
      if (!(await api.isConnected()).isConnected) {
        throw new Error('Varial (Freighter) was not found in this browser. Install it, then reload this page.')
      }
      const { address } = await answer(api.requestAccess())
      await requireTestnet(api)
      return address
    },
    async sign(transactionXdr, address) {
      const api = await loadVarial()
      await requireTestnet(api)
      const signed = await answer(api.signTransaction(transactionXdr, { address, networkPassphrase: Networks.TESTNET }))
      return signed.signedTxXdr
    },
  },
  albedo: {
    name: 'Albedo',
    about: 'Opens a window, nothing to install',
    opensWindow: true,
    connect: async () => (await loadAlbedo()).publicKey({}).then(({ pubkey }) => pubkey, fail),
    sign: async (transactionXdr, address) =>
      (await loadAlbedo())
        .tx({ xdr: transactionXdr, pubkey: address, network: 'testnet' })
        .then(({ signed_envelope_xdr }) => signed_envelope_xdr, fail),
  },
}

/** Loads a wallet's code early, so its window can open straight after the click. */
export function prepareWallet(id: WalletId): void {
  // A failed download shows up again, with a message, when the buyer connects.
  void (id === 'varial' ? loadVarial() : loadAlbedo()).catch(() => undefined)
}

/** Asks a wallet for the buyer's address. */
export async function connectWallet(id: WalletId): Promise<WalletRef> {
  const address = await WALLETS[id].connect()
  if (!StrKey.isValidEd25519PublicKey(address)) {
    throw new Error(`${WALLETS[id].name} did not give an address Sachet can use.`)
  }
  return { id, address }
}

/** Lets a connected wallet approve deposits and recoveries. */
export function walletSigner({ id, address }: WalletRef, approve: Approve): Signer {
  const { name, opensWindow, sign } = WALLETS[id]
  return { address, sign: (transactionXdr) => approve(name, opensWindow, () => sign(transactionXdr, address)) }
}

/** Shortens an address for display. */
export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`
}

async function requireTestnet(api: Awaited<ReturnType<typeof loadVarial>>): Promise<void> {
  const { networkPassphrase } = await answer(api.getNetworkDetails())
  if (networkPassphrase !== Networks.TESTNET) {
    throw new Error('Varial is on another network. Switch it to Test Net, then try again.')
  }
}

/** Varial reports problems in its answer instead of throwing. */
async function answer<T extends { error?: unknown }>(request: Promise<T>): Promise<T> {
  const result = await request
  return result.error ? fail(result.error) : result
}

/** Both wallets use code -4 when the buyer says no. */
function fail(error: unknown): never {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  if (code === -4) throw new Error('You said no in your wallet. Nothing was sent.')
  throw new Error(typeof message === 'string' && message ? `Your wallet said: ${message}` : 'Your wallet did not answer. Try again.')
}
