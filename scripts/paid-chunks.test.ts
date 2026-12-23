import { Keypair, StrKey, rpc, xdr } from '@stellar/stellar-sdk'
import { getLatestCommitment } from '@stellar/mpp/channel/server'
import { Store } from 'mppx/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChunkHandler, createPayer, median } from './paid-chunks.js'

const PRICE = 100n
const channel = StrKey.encodeContract(Buffer.alloc(32, 7))
const currency = StrKey.encodeContract(Buffer.alloc(32, 8))
const commitment = Keypair.random()

/** Fakes the one chain read the SDK needs: the channel's stored commitment key. */
function stubCommitmentKeyRead(): void {
  const storage = [
    {
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('CommitmentKey')]),
      val: xdr.ScVal.scvBytes(commitment.rawPublicKey()),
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

function setup(signer = commitment) {
  const store = Store.memory()
  const handler = createChunkHandler({
    channel,
    commitmentKey: commitment.publicKey(),
    recipient: Keypair.random().publicKey(),
    currency,
    priceBase: PRICE,
    store,
    challengeSecret: 'offline-test-value-that-is-long-enough',
    checkOnChainState: false,
  })
  const accepted = async () => (await getLatestCommitment({ store, channel }))?.amount ?? 0n
  return { handler, payer: createPayer(handler, channel, signer), accepted }
}

describe('paid chunk loop', () => {
  beforeEach(stubCommitmentKeyRead)
  afterEach(() => vi.restoreAllMocks())

  it('asks for payment before releasing a chunk', async () => {
    const { handler } = setup()
    const response = await handler(new Request('http://sachet.spike/chunk'))
    expect(response.status).toBe(402)
  })

  it('releases one chunk per voucher and tracks the cumulative amount', async () => {
    const { payer, accepted } = setup()
    for (let paid = 1n; paid <= 3n; paid++) {
      expect((await payer.buyChunk()).status).toBe(200)
      expect(await accepted()).toBe(paid * PRICE)
    }
  })

  it('lets two payers continue one channel when they share a store', async () => {
    const { handler, accepted } = setup()
    const store = Store.memory()
    await createPayer(handler, channel, commitment, store).buyChunk()
    const second = createPayer(handler, channel, commitment, store)
    expect((await second.buyChunk()).status).toBe(200)
    expect(await accepted()).toBe(PRICE * 2n)
  })

  it('accepts an exact voucher and rejects its replay', async () => {
    const { payer, accepted } = setup()
    const voucher = await payer.signVoucher(PRICE)
    expect((await payer.sendVoucher(voucher)).status).toBe(200)
    expect((await payer.sendVoucher(voucher)).status).toBe(400)
    expect(await accepted()).toBe(PRICE)
  })

  it.each([
    ['one unit short', PRICE - 1n],
    ['one unit over', PRICE + 1n],
  ])('rejects a voucher that is %s', async (_name, amount) => {
    const { payer, accepted } = setup()
    const response = await payer.sendVoucher(await payer.signVoucher(amount))
    expect(response.status).toBe(400)
    expect(await accepted()).toBe(0n)
  })

  it('rejects a voucher signed with the wrong key', async () => {
    const { payer, accepted } = setup(Keypair.random())
    const response = await payer.sendVoucher(await payer.signVoucher(PRICE))
    expect(response.status).toBe(402)
    expect(await accepted()).toBe(0n)
  })
})

describe('median', () => {
  it('handles odd, even and empty lists', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(() => median([])).toThrow()
  })
})
