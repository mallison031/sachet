/**
 * Day 1 spike: open a channel, pay three vouchers, close, and prove the refund path.
 *
 *   pnpm spike          dry run: simulates the upload, sends nothing
 *   pnpm spike --live   sends real testnet transactions and writes .spike/statement.json
 */
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { Keypair, Operation, rpc } from '@stellar/stellar-sdk'
import {
  closeWithLatestCommitment,
  getChannelState,
  getLatestCommitment,
} from '@stellar/mpp/channel/server'
import { buildStatement, chunkPrice, serializeStatement, type Chunk, type Voucher } from '@sachet/core'
import { Store } from 'mppx/server'
import { createChunkHandler, createPayer, median } from './paid-chunks.js'
import * as testnet from '@sachet/cli/testnet'

const WASM_PATH = 'contracts/one-way-channel/target/wasm32v1-none/release/channel.wasm'
const OUTPUT_DIR = '.spike'
const DEPOSIT = 10_000_000n
const CHUNK_UNITS = 16
const PRICE_PER_1K_UNITS = 625_000n
const PRICE = chunkPrice(CHUNK_UNITS, PRICE_PER_1K_UNITS)
const VOUCHERS = 3
const LATENCY_SAMPLES = 10
const MAX_ATTEMPTS = 3
/** Long enough that the funder cannot reclaim the deposit during the run. */
const SAFE_WAIT_LEDGERS = 17_280
const SHORT_WAIT_LEDGERS = 5

/** Throws with the server's stated reason unless the chunk was released. */
async function assertPaid(response: Response, label: string): Promise<void> {
  if (response.status !== 200) {
    throw new Error(`${label} got ${response.status}: ${await response.text()}`)
  }
}

/** Sends a request, retrying a 402 and recording why each one was refused. */
async function withRetries(
  send: () => Promise<Response>,
  label: string,
  refusals: string[],
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const response = await send()
    if (response.status !== 402 || attempt === MAX_ATTEMPTS) return assertPaid(response, label)
    refusals.push(`${label}: ${await response.text()}`)
  }
}

/** Pays for `count` chunks and returns how long each one took in milliseconds. */
async function timeChunks(
  buyChunk: () => Promise<Response>,
  count: number,
  refusals: string[],
  onPaid: () => Promise<void>,
): Promise<number[]> {
  const timings: number[] = []
  for (let index = 0; index < count; index++) {
    const start = performance.now()
    await withRetries(buyChunk, `Voucher ${index + 1} of ${count}`, refusals)
    timings.push(Math.round(performance.now() - start))
    await onPaid()
  }
  return timings
}

/** Opens a channel, streams vouchers, closes it and checks who got paid. */
async function runPaidSession(wasmHash: Buffer, funder: Keypair, recipient: Keypair) {
  const commitmentKey = Keypair.random()
  const { channel, openHash } = await testnet.deployChannel({
    wasmHash,
    funder,
    recipient: recipient.publicKey(),
    commitmentKey,
    depositBase: DEPOSIT,
    refundWaitingLedgers: SAFE_WAIT_LEDGERS,
  })
  console.log(`Opened ${channel} in ${openHash}`)

  const store = Store.memory()
  const payerStore = Store.memory()
  const refusals: string[] = []
  const createdAt = new Date().toISOString()
  const chunks: Chunk[] = []
  const vouchers: Voucher[] = []
  const record = async () => {
    const latest = await getLatestCommitment({ store, channel })
    assert.ok(latest, 'No voucher was stored')
    const seq = chunks.length + 1
    const cumulativeBase = latest.amount
    const textSha256 = createHash('sha256').update('paid text').digest('hex')
    chunks.push({ seq, units: CHUNK_UNITS, textSha256, priceBase: PRICE, cumulativeBase })
    const signatureHex = Buffer.from(latest.signature).toString('hex')
    vouchers.push({ seq, cumulativeBase, signatureHex, receivedAt: new Date().toISOString() })
  }
  const settings = {
    channel,
    commitmentKey: commitmentKey.publicKey(),
    recipient: recipient.publicKey(),
    currency: testnet.NATIVE_TOKEN,
    priceBase: PRICE,
    store,
    challengeSecret: randomBytes(32).toString('hex'),
  }
  const checked = createPayer(
    createChunkHandler({ ...settings, checkOnChainState: true }),
    channel,
    commitmentKey,
    payerStore,
  )
  const firstVouchers = await timeChunks(checked.buyChunk, VOUCHERS, refusals, record)
  console.log(`Paid ${VOUCHERS} vouchers`)

  const paid = PRICE * BigInt(VOUCHERS)
  let replay = ''
  const sendExact = async () => {
    replay = await checked.signVoucher(paid + PRICE)
    return checked.sendVoucher(replay)
  }
  await withRetries(sendExact, 'Exact voucher', refusals)
  await record()
  assert.notEqual((await checked.sendVoucher(replay)).status, 200, 'Replay was accepted')
  const underpaid = await checked.signVoucher(paid + PRICE * 2n - 1n)
  assert.notEqual((await checked.sendVoucher(underpaid)).status, 200, 'Underpayment was accepted')
  console.log('Rejected a replayed and an underpaid voucher')

  const unchecked = createPayer(
    createChunkHandler({ ...settings, checkOnChainState: false }),
    channel,
    commitmentKey,
    payerStore,
  )
  const withStateRead = await timeChunks(checked.buyChunk, LATENCY_SAMPLES, refusals, record)
  // The first unchecked voucher reads the commitment key once, so leave it out.
  await timeChunks(unchecked.buyChunk, 1, refusals, record)
  const withoutStateRead = await timeChunks(unchecked.buyChunk, LATENCY_SAMPLES, refusals, record)

  const highest = (await getLatestCommitment({ store, channel }))?.amount
  const funderBefore = await testnet.nativeBalance(funder.publicKey())
  const closeHash = await closeWithLatestCommitment({
    store,
    channel,
    feePayer: { envelopeSigner: recipient },
    network: 'stellar:testnet',
  })
  assert.ok(highest && closeHash, 'Close sent nothing')
  const refund = (await testnet.nativeBalance(funder.publicKey())) - funderBefore
  const state = await getChannelState({ channel })
  assert.equal(state.withdrawn, highest, 'Recipient was not paid the highest voucher')
  assert.equal(refund, DEPOSIT - highest, 'Funder did not get the exact remainder')
  assert.equal(state.balance, 0n)
  console.log(`Closed in ${closeHash}`)

  const statement = buildStatement({
    session: {
      id: channel,
      channelId: channel,
      funder: funder.publicKey(),
      recipient: recipient.publicKey(),
      commitmentPubkey: Buffer.from(commitmentKey.rawPublicKey()).toString('hex'),
      asset: testnet.NATIVE_TOKEN,
      depositBase: DEPOSIT,
      priceList: {
        model: 'none, fixed spike text',
        pricePer1kUnitsBase: PRICE_PER_1K_UNITS,
        unitDefinition: 'one simulated unit',
      },
      chunkUnits: CHUNK_UNITS,
      openedTx: openHash,
      createdAt,
    },
    chunks,
    vouchers,
    closeTxHash: closeHash,
    generatedAt: new Date().toISOString(),
  })
  await mkdir(OUTPUT_DIR, { recursive: true })
  await writeFile(`${OUTPUT_DIR}/statement.json`, serializeStatement(statement))
  console.log(`Saved ${OUTPUT_DIR}/statement.json`)

  const { envelopeXdr, resultXdr, resultMetaXdr } = await testnet.server._getTransaction(closeHash)
  return {
    channel,
    openHash,
    closeHash,
    depositStroops: DEPOSIT,
    paidStroops: highest,
    refundStroops: refund,
    refusals,
    latencyMs: {
      firstVouchers,
      withStateRead: { median: median(withStateRead), samples: withStateRead },
      withoutStateRead: { median: median(withoutStateRead), samples: withoutStateRead },
    },
    closeTransaction: { envelopeXdr, resultXdr, resultMetaXdr },
  }
}

/** Recovers a deposit without any help from the recipient. */
async function runRefundPath(wasmHash: Buffer, funder: Keypair, recipient: Keypair) {
  const { channel, openHash } = await testnet.deployChannel({
    wasmHash,
    funder,
    recipient: recipient.publicKey(),
    commitmentKey: Keypair.random(),
    depositBase: DEPOSIT,
    refundWaitingLedgers: SHORT_WAIT_LEDGERS,
  })
  const closeStart = await testnet.submit(testnet.channelCall(channel, 'close_start'), funder)
  const early = await testnet.simulate(testnet.channelCall(channel, 'refund'), funder.publicKey())
  assert.ok(rpc.Api.isSimulationError(early), 'Refund was allowed before the waiting period')
  assert.match(early.error, /Error\(Contract, #3\)/, 'Early refund failed for another reason')
  await testnet.waitForLedger(closeStart.ledger + SHORT_WAIT_LEDGERS + 1)
  const refund = await testnet.submit(testnet.channelCall(channel, 'refund'), funder)
  assert.equal((await getChannelState({ channel })).balance, 0n)
  console.log(`Recovered the deposit from ${channel} in ${refund.hash}`)
  return { channel, openHash, closeStartHash: closeStart.hash, refundHash: refund.hash }
}

async function main(): Promise<void> {
  const wasm = await readFile(WASM_PATH).catch(() => {
    throw new Error('Contract is not built. Run `pnpm build:contract` first.')
  })
  const upload = Operation.uploadContractWasm({ wasm })
  const wasmSha256 = createHash('sha256').update(wasm).digest('hex')
  await testnet.assertTestnet()

  if (!process.argv.includes('--live')) {
    const simulation = await testnet.simulate(upload)
    if (!rpc.Api.isSimulationSuccess(simulation)) throw new Error('Upload simulation failed')
    console.log(`Dry run. Nothing was sent.\nWasm SHA-256: ${wasmSha256}`)
    console.log(`Upload simulates cleanly. Resource fee: ${simulation.minResourceFee} stroops`)
    return
  }

  const [funder, recipient] = await Promise.all([
    testnet.createFundedAccount(),
    testnet.createFundedAccount(),
  ])
  const uploaded = await testnet.submit(upload, funder)
  const wasmHash = Buffer.from(wasmSha256, 'hex')
  const startedAt = new Date().toISOString()
  const session = await runPaidSession(wasmHash, funder, recipient)
  await save({ startedAt, wasmSha256, uploadHash: uploaded.hash, session })
  const refundPath = await runRefundPath(wasmHash, funder, recipient)
  await save({ startedAt, wasmSha256, uploadHash: uploaded.hash, session, refundPath })
}

/** Writes results after each stage, so a later failure cannot lose them. */
async function save(result: object): Promise<void> {
  const json = JSON.stringify(
    result,
    (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value),
    2,
  )
  await mkdir(OUTPUT_DIR, { recursive: true })
  await writeFile(`${OUTPUT_DIR}/result.json`, `${json}\n`)
  console.log(`Saved ${OUTPUT_DIR}/result.json`)
}

await main()
