import { countCharacters, createBill, isPieceSignatureValid, fingerprint, termsBytes, UNIT_DEFINITION, verifyStatement, type StatementSession } from '@sachet/core'
import { stellar as buyerSide } from '@stellar/mpp/channel/client'
import { getLatestCommitment, stellar as sellerSide } from '@stellar/mpp/channel/server'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { Mppx as Buyer } from 'mppx/client'
import { Mppx as Seller, Store } from 'mppx/server'
import { afterEach, expect, it, vi } from 'vitest'
import * as t from './testing.js'

// Another developer's service, written only with Stellar's payment library and our add-on. It shares
// no code with our gateway. This is the example in docs/BILL_FORMAT.md, on a pretend chain.
const seller = Keypair.random()
const chain = new t.FakeChain(StrKey.encodeContract(Buffer.alloc(32, 8)))
chain.info.recipient = seller.publicKey()
chain.info.depositedBase = 1_000_000n
const { funder, asset, commitmentPubkey, depositedBase } = chain.info
const terms = {
  channelId: t.channelId,
  openedTx: t.registration.openedTx,
  chunkUnits: 64,
  priceList: { model: 'weather-by-text', pricePer1kUnitsBase: 25_000n, unitDefinition: UNIT_DEFINITION },
}
const session: StatementSession = {
  id: 'weather-1',
  funder,
  recipient: seller.publicKey(),
  commitmentPubkey,
  asset,
  depositBase: depositedBase,
  termsSignatureHex: Buffer.from(t.buyer.sign(termsBytes(terms))).toString('hex'),
  createdAt: '2026-12-28T09:00:00.000Z',
  ...terms,
}
const REPORTS = ['Lagos: 31 degrees, light rain after four.', 'Kano: 24 degrees, dry and dusty.']

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('lets any seller on Stellar’s payment library give a bill the buyer can check', async () => {
  t.stubCommitmentKeyRead()
  const store = Store.memory()
  const channel = session.channelId
  const payments = Seller.create({
    secretKey: 'test-only-value-that-is-long-enough',
    realm: 'weather',
    methods: [
      sellerSide.channel({
        channel,
        commitmentKey: t.buyer.publicKey(),
        recipient: seller.publicKey(),
        currency: asset,
        store,
        rpcUrl: 'https://localhost',
        network: 'stellar:testnet',
        decimals: 0,
        checkOnChainState: false,
      }),
    ],
  })
  const bill = createBill(session, seller)

  // The service: one report per paid request.
  const serve = async (request: Request): Promise<Response> => {
    const text = REPORTS[bill.lines().chunks.length] ?? ''
    const units = countCharacters(text)
    const result = await payments.channel({ amount: `${bill.price(units)}`, channel })(request)
    if (result.status === 402) return result.challenge
    const paid = await getLatestCommitment({ store, channel })
    const piece = bill.add({ units, text, signatureHex: Buffer.from(paid!.signature).toString('hex') })
    return result.withReceipt(Response.json(piece))
  }

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => serve(new Request(input, init)))
  const wallet = Buyer.create({
    polyfill: false,
    maxPaymentRetries: 1,
    methods: [buyerSide.channel({ commitmentKey: t.buyer, allowedChannels: [channel], network: 'stellar:testnet' })],
  })
  for (const text of REPORTS) {
    const piece = (await (await wallet.fetch('http://weather.test/report', { method: 'POST' })).json()) as { seq: number; units: number; text: string; paidBase: string; sellerSignatureHex: string }
    expect(piece.text).toBe(text)
    const line = { seq: piece.seq, units: piece.units, textSha256: fingerprint(text), priceBase: BigInt(piece.units * 25), cumulativeBase: BigInt(piece.paidBase) }
    expect(isPieceSignatureValid(seller.publicKey(), channel, UNIT_DEFINITION, line, piece.sellerSignatureHex)).toBe(true)
  }

  const last = bill.lines().vouchers.at(-1)!
  await chain.closeChannel({ channelId: channel, amountBase: last.cumulativeBase, signatureHex: last.signatureHex, store })
  const report = await verifyStatement(bill.finish(t.CLOSE_TX), async () => chain.closeRecord())
  expect(report.checks.flatMap(({ problems }) => problems)).toEqual([])
  expect(report.checks).toHaveLength(8)
})
