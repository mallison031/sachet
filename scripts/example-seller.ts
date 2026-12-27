/**
 * A seller that is not an AI chat. It sells translated phrases by the character on testnet, and gives
 * the buyer a bill that both sides signed. Copy it to start your own: change SERVICE and `translate`.
 * Buyer and seller run side by side here, so one command shows the whole deal.
 *
 *   pnpm example-seller --live
 *   pnpm example-seller --live --cheat    the seller bills 12 characters for 10, and the buyer keeps proof
 */
import { writeFile } from 'node:fs/promises'
import { patiently, readCloseFromHorizon } from '@sachet/cli/horizon'
import * as testnet from '@sachet/cli/testnet'
import {
  CHANNEL_WASM_HASH,
  checkProof,
  claimFrom,
  countCharacters,
  createBill,
  serializeProof,
  serializeStatement,
  signPayment,
  termsBytes,
  UNIT_DEFINITION,
  verifyStatement,
  type Check,
  type OverchargeProof,
  type SignedPiece,
} from '@sachet/core'
import { close } from '@stellar/mpp/channel/server'
import { Keypair } from '@stellar/stellar-sdk'

/** What you sell. The buyer signs these words and prices before paying anything. */
const SERVICE = { model: 'phrasebook-en-fr', pricePer1kUnitsBase: 25_000n, openingFeeBase: 25_000n, unitDefinition: UNIT_DEFINITION }
const PHRASES = ['Good morning', 'How much is it?', 'Good night', 'Goodbye']
const MOST_AT_ONCE = 64
const DEPOSIT = 10_000_000n
const REFUND_WAIT_LEDGERS = 720
const BILL_PATH = 'example-seller-bill.json'
const PROOF_PATH = 'example-seller-proof.json'
/** With --cheat, the seller adds two characters to the count of this phrase. */
const PADDED = 'Good night'

/** The service itself. A real one would call your own code or model here. */
function translate(phrase: string): string {
  const book: Record<string, string> = { 'Good morning': 'Bonjour', 'How much is it?': 'C’est combien ?', 'Good night': 'Bonne nuit', Goodbye: 'Au revoir' }
  const found = book[phrase]
  if (!found) throw new Error(`No translation for ${phrase}`)
  return found
}

function print(checks: Check[]): void {
  for (const { name, problems } of checks) console.log(`${problems.length > 0 ? 'FAIL' : 'ok  '}  ${name}`)
}

async function trade(isCheating: boolean): Promise<void> {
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
  const terms = { channelId, openedTx, chunkUnits: MOST_AT_ONCE, priceList: SERVICE }

  // The seller keeps a bill for this channel.
  const bill = createBill(
    {
      id: 'example-1',
      funder: buyer.publicKey(),
      recipient: seller.publicKey(),
      commitmentPubkey: Buffer.from(paymentKey.rawPublicKey()).toString('hex'),
      asset: testnet.NATIVE_TOKEN,
      depositBase: DEPOSIT,
      termsSignatureHex: Buffer.from(paymentKey.sign(termsBytes(terms))).toString('hex'),
      createdAt: new Date().toISOString(),
      ...terms,
    },
    seller,
  )

  let paidBase = 0n
  let proof: OverchargeProof | null = null
  for (const phrase of PHRASES) {
    // Seller: name the price of the next piece.
    const text = translate(phrase)
    const units = countCharacters(text) + (isCheating && phrase === PADDED ? 2 : 0)
    const priceBase = bill.price(units)
    // Buyer: sign the new total. Seller: check it, then send the text with a signature on what was billed.
    paidBase += priceBase
    const piece: SignedPiece = bill.add({ units, text, signatureHex: signPayment(paymentKey, channelId, paidBase) })
    console.log(`${phrase} -> ${piece.text}   billed ${piece.units} characters`)
    // Buyer: count the text, and keep the seller's claim if the count is wrong.
    const claim = claimFrom(seller.publicKey(), channelId, SERVICE.unitDefinition, { ...piece, priceBase, paidBase })
    if (!claim) throw new Error('The seller did not sign what it sent')
    if (piece.units > countCharacters(piece.text)) {
      console.log(`The buyer counted ${countCharacters(piece.text)}, so it pays for nothing more.`)
      proof = claim
      break
    }
  }

  // The seller closes with the last payment. The change goes back to the buyer.
  const last = bill.lines().vouchers.at(-1)
  if (!last) throw new Error('Nothing was sold')
  const closedTx = await close({
    channel: channelId,
    feePayer: { envelopeSigner: seller },
    network: 'stellar:testnet',
    amount: last.cumulativeBase,
    signature: Buffer.from(last.signatureHex, 'hex'),
  })
  const statement = bill.finish(closedTx)
  await writeFile(BILL_PATH, serializeStatement(statement))
  console.log(`\nClosed in ${closedTx}\nThe bill, in ${BILL_PATH}:`)
  const billReport = await verifyStatement(statement, patiently(readCloseFromHorizon))
  print(billReport.checks)

  if (proof) {
    const file = { ...proof, closedTx }
    await writeFile(PROOF_PATH, serializeProof(file))
    const { isProven, billed, received, checks } = await checkProof(file, testnet.readSeller)
    console.log(`\nThe proof, in ${PROOF_PATH}:`)
    print(checks)
    console.log(isProven ? `PROVEN  The seller billed ${billed} characters for ${received}. Its bill adds up, and only the count is a lie.` : 'NOT PROVEN')
    if (!isProven) process.exitCode = 1
  }
  if (!billReport.ok) process.exitCode = 1
  console.log('\nCheck either file at https://sachet-bill.vercel.app or with pnpm verify <file>')
}

if (process.argv.includes('--live')) await trade(process.argv.includes('--cheat'))
else console.log('This sends real testnet transactions with free test money. Add --live to run it.')
