/**
 * A seller that is not an AI chat. It sells translated phrases on testnet and writes a bill
 * that Sachet's checker accepts. Copy it to start your own: change SERVICE and `translate`.
 * Buyer and seller run side by side here so one command shows the whole deal.
 *
 *   pnpm example-seller --live
 */
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { patiently, readCloseFromHorizon } from '@sachet/cli/horizon'
import * as testnet from '@sachet/cli/testnet'
import {
  buildStatement,
  CHANNEL_WASM_HASH,
  commitmentBytes,
  isVoucherSignatureValid,
  paymentPrice,
  serializeStatement,
  termsBytes,
  verifyStatement,
  type Chunk,
  type Voucher,
} from '@sachet/core'
import { close } from '@stellar/mpp/channel/server'
import { Keypair } from '@stellar/stellar-sdk'

/** What you sell. The buyer signs these words and prices before paying anything. */
const SERVICE = { model: 'phrasebook-en-fr', pricePer1kUnitsBase: 5_000_000n, openingFeeBase: 25_000n, unitDefinition: 'one translated phrase' }
const PHRASES = ['Good morning', 'How much is it?', 'Thank you', 'Goodbye']
const BILL_PATH = 'example-seller-bill.json'
const DEPOSIT = 10_000_000n
const REFUND_WAIT_LEDGERS = 720

/** The service itself. A real one would call your own code or model here. */
function translate(phrase: string): string {
  const book: Record<string, string> = { 'Good morning': 'Bonjour', 'How much is it?': 'C’est combien ?', 'Thank you': 'Merci', Goodbye: 'Au revoir' }
  const found = book[phrase]
  if (!found) throw new Error(`No translation for ${phrase}`)
  return found
}

async function sell(): Promise<void> {
  await testnet.assertTestnet()
  const [buyer, seller] = await Promise.all([testnet.createFundedAccount(), testnet.createFundedAccount()])

  // The buyer locks a deposit, then signs the price list with the key that will sign payments.
  const paymentKey = Keypair.random()
  const { channel: channelId, openHash: openedTx } = await testnet.deployChannel({
    wasmHash: Buffer.from(CHANNEL_WASM_HASH, 'hex'),
    funder: buyer,
    recipient: seller.publicKey(),
    commitmentKey: paymentKey,
    depositBase: DEPOSIT,
    refundWaitingLedgers: REFUND_WAIT_LEDGERS,
  })
  const createdAt = new Date().toISOString()
  const terms = { channelId, openedTx, chunkUnits: 1, priceList: SERVICE }
  const sign = (bytes: Buffer) => Buffer.from(paymentKey.sign(bytes)).toString('hex')
  const termsSignatureHex = sign(termsBytes(terms))
  const commitmentPubkey = Buffer.from(paymentKey.rawPublicKey()).toString('hex')

  const chunks: Chunk[] = []
  const vouchers: Voucher[] = []
  let cumulativeBase = 0n
  for (const [index, phrase] of PHRASES.entries()) {
    const seq = index + 1
    const text = translate(phrase)
    const priceBase = paymentPrice(seq === 1, 1, SERVICE)
    cumulativeBase += priceBase
    // The buyer signs the new total. The seller checks and keeps it before handing over the phrase.
    const voucher = { seq, cumulativeBase, signatureHex: sign(commitmentBytes(channelId, cumulativeBase)), receivedAt: new Date().toISOString() }
    if (!isVoucherSignatureValid(channelId, commitmentPubkey, voucher)) throw new Error('The buyer’s signature is wrong')
    vouchers.push(voucher)
    chunks.push({ seq, units: 1, textSha256: createHash('sha256').update(text).digest('hex'), priceBase, cumulativeBase })
    console.log(`${phrase} -> ${text}   ${priceBase} stroops`)
  }

  // The seller closes with the last signature. The change goes back to the buyer.
  const last = vouchers.at(-1)
  if (!last) throw new Error('Nothing was sold')
  const closeTxHash = await close({
    channel: channelId,
    feePayer: { envelopeSigner: seller },
    network: 'stellar:testnet',
    amount: last.cumulativeBase,
    signature: Buffer.from(last.signatureHex, 'hex'),
  })
  const session = { id: 'example-1', funder: buyer.publicKey(), recipient: seller.publicKey(), commitmentPubkey, asset: testnet.NATIVE_TOKEN, depositBase: DEPOSIT, termsSignatureHex, createdAt, ...terms }
  const bill = buildStatement({ session, chunks, vouchers, closeTxHash, generatedAt: new Date().toISOString() })
  await writeFile(BILL_PATH, serializeStatement(bill))

  const { ok, checks } = await verifyStatement(bill, patiently(readCloseFromHorizon))
  for (const { name, problems } of checks) console.log(`${problems.length ? 'FAIL' : 'ok  '}  ${name}`)
  console.log(`${ok ? 'PASS' : 'FAIL'}  Closed in ${closeTxHash}\nThe bill is in ${BILL_PATH}. Check it at https://sachet-bill.vercel.app`)
  if (!ok) process.exitCode = 1
}

if (process.argv.includes('--live')) await sell()
else console.log('This sends real testnet transactions with free test money. Add --live to run it.')
