import { Account, Address, Keypair, Networks, Operation, rpc, StrKey, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { deployChannel, finishDeployment, readSeller, server, startRecovery, type Signer } from './testnet.js'

const { SUCCESS, FAILED, NOT_FOUND } = rpc.Api.GetTransactionStatus
const CHANNEL = StrKey.encodeContract(Buffer.alloc(32, 7))
const owner = Keypair.random()
const now = () => Math.floor(Date.now() / 1000)
const answer = (status: rpc.Api.GetTransactionStatus, more: object = {}) =>
  ({ status, latestLedgerCloseTime: now(), oldestLedgerCloseTime: 0, ...more }) as rpc.Api.GetTransactionResponse
const deployed = answer(SUCCESS, { returnValue: new Address(CHANNEL).toScVal() })

/** Stands in for a wallet app. It can change the transaction or refuse. */
function pretendWallet(change: (xdr: string) => string = signed): Signer & { asked: number } {
  const wallet = { address: owner.publicKey(), asked: 0, sign: async (xdr: string) => (wallet.asked++, change(xdr)) }
  return wallet
}

function signed(xdr: string): string {
  const transaction = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
  transaction.sign(owner)
  return transaction.toXDR()
}

const parameters = (funder: Keypair | Signer) => ({
  wasmHash: Buffer.alloc(32, 1),
  funder,
  recipient: Keypair.random().publicKey(),
  commitmentKey: Keypair.random(),
  depositBase: 10_000_000n,
  refundWaitingLedgers: 720,
})

beforeEach(() => {
  vi.spyOn(server, 'getAccount').mockImplementation(async (address) => new Account(address, '1'))
  vi.spyOn(server, 'prepareTransaction').mockImplementation(async (transaction) => transaction as Transaction)
  vi.spyOn(server, 'sendTransaction').mockResolvedValue({ status: 'PENDING', hash: 'aa' } as rpc.Api.SendTransactionResponse)
  vi.spyOn(server, 'pollTransaction').mockResolvedValue(deployed)
})
afterEach(() => vi.restoreAllMocks())

test('a wallet approves the deposit once, and it is the depositor', async () => {
  const wallet = pretendWallet()
  const { channel } = await deployChannel(parameters(wallet))
  expect(channel).toBe(CHANNEL)
  expect(wallet.asked).toBe(1)
  expect(vi.mocked(server.sendTransaction).mock.calls[0]?.[0]).toMatchObject({ source: owner.publicKey() })
})

test('nothing is sent when the buyer says no', async () => {
  const wallet = pretendWallet(() => {
    throw new Error('You said no')
  })
  await expect(deployChannel(parameters(wallet))).rejects.toThrow('You said no')
  expect(server.sendTransaction).not.toHaveBeenCalled()
})

test('nothing is sent when the wallet returns a different transaction', async () => {
  const other = new TransactionBuilder(new Account(owner.publicKey(), '1'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.bumpSequence({ bumpTo: '9' }))
    .setTimeout(60)
    .build()
  const onSigned = vi.fn()
  const deploy = deployChannel(parameters(pretendWallet(() => signed(other.toXDR()))), onSigned)
  await expect(deploy).rejects.toThrow('different transaction')
  expect(onSigned).not.toHaveBeenCalled()
  expect(server.sendTransaction).not.toHaveBeenCalled()
})

test('nothing is sent when the wallet did not sign', async () => {
  await expect(deployChannel(parameters(pretendWallet((xdr) => xdr)))).rejects.toThrow('did not sign')
  expect(server.sendTransaction).not.toHaveBeenCalled()
})

test('the signed deposit is handed over before it is sent', async () => {
  const onSigned = vi.fn(() => expect(server.sendTransaction).not.toHaveBeenCalled())
  await deployChannel(parameters(pretendWallet()), onSigned)
  expect(onSigned).toHaveBeenCalledOnce()
})

test('a wallet also approves taking the deposit back', async () => {
  const wallet = pretendWallet()
  // The wait is read by simulation, which is not what this test is about.
  vi.spyOn(server, 'simulateTransaction').mockRejectedValue(new Error('stop here'))
  await expect(startRecovery(CHANNEL, wallet)).rejects.toThrow('stop here')
  expect(wallet.asked).toBe(1)
  expect(server.sendTransaction).toHaveBeenCalledOnce()
})

async function signedDeposit(): Promise<string> {
  let saved = ''
  await deployChannel(parameters(pretendWallet()), (xdr) => (saved = xdr))
  vi.mocked(server.sendTransaction).mockClear()
  return saved
}

test('after a reload, a deposit that went through is found and not sent again', async () => {
  const saved = await signedDeposit()
  vi.spyOn(server, 'getTransaction').mockResolvedValue(deployed)
  expect((await finishDeployment(saved, 0))?.channel).toBe(CHANNEL)
  expect(server.sendTransaction).not.toHaveBeenCalled()
})

test('after a reload before sending, the same deposit is sent', async () => {
  const saved = await signedDeposit()
  vi.spyOn(server, 'getTransaction').mockResolvedValueOnce(answer(NOT_FOUND)).mockResolvedValueOnce(deployed)
  expect((await finishDeployment(saved, 0))?.channel).toBe(CHANNEL)
  expect((vi.mocked(server.sendTransaction).mock.calls[0]?.[0] as Transaction).toXDR()).toBe(saved)
})

test('a deposit is given up only when it can never go through', async () => {
  const saved = await signedDeposit()
  const find = vi.spyOn(server, 'getTransaction').mockResolvedValue(answer(FAILED))
  expect(await finishDeployment(saved, 0)).toBeNull()
  find.mockResolvedValue(answer(NOT_FOUND, { latestLedgerCloseTime: now() + 3600 }))
  expect(await finishDeployment(saved, 0)).toBeNull()
  // The server has forgotten that far back, so a missing record proves nothing.
  find.mockResolvedValue(answer(NOT_FOUND, { latestLedgerCloseTime: now() + 9999, oldestLedgerCloseTime: now() + 3600 }))
  await expect(finishDeployment(saved, 0)).rejects.toThrow('no longer remembers')
})

describe('who a channel pays', () => {
  const seller = Keypair.random().publicKey()
  const says = (result: object) => vi.spyOn(server, 'simulateTransaction').mockResolvedValue(result as rpc.Api.SimulateTransactionResponse)
  const known = { transactionData: {}, result: { retval: new Address(seller).toScVal() } }

  test('comes from the channel itself', async () => {
    says(known)
    expect(await readSeller({ channelId: CHANNEL })).toBe(seller)
  })

  test('comes from the closing transaction when the channel is too old to read', async () => {
    says({ error: 'missing' })
    const close = { successful: true, channelId: CHANNEL, amountBase: 5n, signatureHex: '', transfers: [{ from: CHANNEL, to: seller, asset: 'x', amountBase: 5n }, { from: CHANNEL, to: owner.publicKey(), asset: 'x', amountBase: 95n }] }
    expect(await readSeller({ channelId: CHANNEL, closedTx: 'aa' }, async () => close)).toBe(seller)
    // The buyer's change also leaves the channel, and must never name the buyer as the seller.
    expect(await readSeller({ channelId: CHANNEL, closedTx: 'aa' }, async () => ({ ...close, transfers: close.transfers.slice(1) }))).toBeNull()
    expect(await readSeller({ channelId: StrKey.encodeContract(Buffer.alloc(32, 9)), closedTx: 'aa' }, async () => close)).toBeNull()
  })

  test('is unknown for something that is not a channel', async () => {
    says({ error: 'missing' })
    expect(await readSeller({ channelId: CHANNEL })).toBeNull()
  })
})
