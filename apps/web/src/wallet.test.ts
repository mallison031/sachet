import { Keypair, Networks } from '@stellar/stellar-sdk'
import { beforeEach, expect, test, vi } from 'vitest'
import { connectWallet, walletSigner, type Approve } from './wallet.js'

const varial = vi.hoisted(() => ({
  isConnected: vi.fn(),
  requestAccess: vi.fn(),
  getNetworkDetails: vi.fn(),
  signTransaction: vi.fn(),
}))
const albedo = vi.hoisted(() => ({ publicKey: vi.fn(), tx: vi.fn() }))
vi.mock('@stellar/varial-sdk', () => varial)
vi.mock('@albedo-link/intent', () => ({ default: { default: albedo } }))

const address = Keypair.random().publicKey()
const atOnce: Approve = (_wallet, _needsClick, ask) => ask()

beforeEach(() => {
  vi.resetAllMocks()
  varial.isConnected.mockResolvedValue({ isConnected: true })
  varial.requestAccess.mockResolvedValue({ address })
  varial.getNetworkDetails.mockResolvedValue({ networkPassphrase: Networks.TESTNET })
  varial.signTransaction.mockResolvedValue({ signedTxXdr: 'signed' })
  albedo.publicKey.mockResolvedValue({ pubkey: address })
  albedo.tx.mockResolvedValue({ signed_envelope_xdr: 'signed' })
})

test('both wallets connect, and are asked to sign for testnet only', async () => {
  for (const id of ['varial', 'albedo'] as const) {
    const wallet = await connectWallet(id)
    expect(wallet).toEqual({ id, address })
    expect(await walletSigner(wallet, atOnce).sign('unsigned')).toBe('signed')
  }
  expect(varial.signTransaction).toHaveBeenCalledWith('unsigned', { address, networkPassphrase: Networks.TESTNET })
  expect(albedo.tx).toHaveBeenCalledWith({ xdr: 'unsigned', pubkey: address, network: 'testnet' })
})

test('only the wallet that opens a window waits for a click', async () => {
  const approve = vi.fn(atOnce)
  await walletSigner({ id: 'varial', address }, approve as Approve).sign('unsigned')
  await walletSigner({ id: 'albedo', address }, approve as Approve).sign('unsigned')
  expect(approve.mock.calls.map(([, needsClick]) => needsClick)).toEqual([false, true])
})

test('Varial on another network is refused before connecting or signing', async () => {
  varial.getNetworkDetails.mockResolvedValue({ networkPassphrase: Networks.PUBLIC })
  await expect(connectWallet('varial')).rejects.toThrow('Switch it to Test Net')
  await expect(walletSigner({ id: 'varial', address }, atOnce).sign('unsigned')).rejects.toThrow('Switch it to Test Net')
  expect(varial.signTransaction).not.toHaveBeenCalled()
})

test('a missing extension is explained', async () => {
  varial.isConnected.mockResolvedValue({ isConnected: false })
  await expect(connectWallet('varial')).rejects.toThrow('Install it')
})

test('saying no is explained the same way in both wallets', async () => {
  const no = { code: -4, message: 'rejected' }
  varial.signTransaction.mockResolvedValue({ signedTxXdr: '', error: no })
  albedo.tx.mockRejectedValue(no)
  for (const id of ['varial', 'albedo'] as const) {
    await expect(walletSigner({ id, address }, atOnce).sign('unsigned')).rejects.toThrow('You said no')
  }
})

test('an address that is not a normal account is refused', async () => {
  albedo.publicKey.mockResolvedValue({ pubkey: 'CABC' })
  await expect(connectWallet('albedo')).rejects.toThrow('did not give an address')
})
