/**
 * Proves on testnet that a buyer can never be locked in:
 * 1. the buyer starts a close, and the running gateway collects only what was paid;
 * 2. with no gateway at all, the buyer takes the whole deposit back after the wait.
 *
 *   pnpm recovery-check --live    needs `pnpm dev:gateway` and a model
 */
import assert from 'node:assert/strict'
import { createBuyer, openSession, readGatewayInfo } from '@sachet/cli/client'
import * as testnet from '@sachet/cli/testnet'
import { CHANNEL_WASM_HASH } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'

const GATEWAY = process.env['GATEWAY_URL'] ?? 'http://localhost:8787'
const DEPOSIT = 10_000_000n
const SHORT_WAIT_LEDGERS = 3
const WATCH_ATTEMPTS = 30

async function gatewayClosesFirst(): Promise<string> {
  const info = await readGatewayInfo(GATEWAY)
  const funder = await testnet.createFundedAccount()
  const commitmentKey = Keypair.random()
  const session = await openSession(GATEWAY, info, { funder, commitmentKey }, DEPOSIT)
  const buyer = createBuyer(GATEWAY, session, commitmentKey)
  let paid = 0n
  for await (const chunk of buyer.ask([{ role: 'user', content: 'Say hello.' }])) paid = chunk.paidBase

  await testnet.startRecovery(session.channelId, funder)
  for (let attempt = 0; attempt < WATCH_ATTEMPTS; attempt++) {
    const response = await fetch(`${GATEWAY}/v1/sessions/${session.id}/statement`)
    if (response.ok) {
      // The gateway closed by itself. Nothing here asked it to.
      const { statement, closedTx } = await buyer.close()
      assert.equal(statement?.totals.paidBase, paid)
      assert.equal(statement?.totals.refundedBase, DEPOSIT - paid)
      return `Gateway closed first in ${closedTx}, kept ${paid} stroops`
    }
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  throw new Error(`The gateway did not close ${session.channelId}`)
}

async function buyerRecoversAlone(): Promise<string> {
  const funder = await testnet.createFundedAccount()
  const { channel } = await testnet.deployChannel({
    wasmHash: Buffer.from(CHANNEL_WASM_HASH, 'hex'),
    funder,
    recipient: Keypair.random().publicKey(),
    commitmentKey: Keypair.random(),
    depositBase: DEPOSIT,
    refundWaitingLedgers: SHORT_WAIT_LEDGERS,
  })
  const readyAt = await testnet.startRecovery(channel, funder)
  await testnet.waitForLedger(readyAt)
  const before = await testnet.nativeBalance(funder.publicKey())
  const txHash = await testnet.finishRecovery(channel, funder)
  const gained = (await testnet.nativeBalance(funder.publicKey())) - before
  assert.ok(gained > (DEPOSIT * 9n) / 10n, `Only ${gained} stroops came back`)
  return `Buyer took the deposit back alone in ${txHash}, ${gained} stroops after the network fee`
}

if (process.argv.includes('--live')) {
  await testnet.assertTestnet()
  for (const line of await Promise.all([gatewayClosesFirst(), buyerRecoversAlone()])) console.log(line)
} else {
  console.log('This sends real testnet transactions. Add --live to run it.')
}
