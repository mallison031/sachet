/**
 * Runs a real session through a running gateway: open, chat, pay, close, save the statement.
 * Sends real testnet transactions from a throwaway account.
 *
 *   pnpm e2e --live    needs `pnpm stub-model` or a real model, and `pnpm dev:gateway`
 */
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { commitmentBytes, parseStatement } from '@sachet/core'
import { stellar } from '@stellar/mpp/channel/client'
import { Keypair } from '@stellar/stellar-sdk'
import { Mppx } from 'mppx/client'
import * as testnet from './testnet.js'

const GATEWAY = process.env['GATEWAY_URL'] ?? 'http://localhost:8787'
const DEPOSIT = 10_000_000n
const REFUND_WAIT_LEDGERS = 17_280
const OUTPUT = '.spike/gateway-statement.json'

interface GatewayInfo {
  recipient: string
  contractWasmHash: string
}

async function post(path: string, body: object = {}): Promise<unknown> {
  const response = await fetch(`${GATEWAY}/v1${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  assert.ok(response.ok, `${path} got ${response.status}: ${text}`)
  return JSON.parse(text)
}

async function main(): Promise<void> {
  if (!process.argv.includes('--live')) {
    console.log('This sends real testnet transactions. Add --live to run it.')
    return
  }
  await testnet.assertTestnet()
  const info = (await (await fetch(`${GATEWAY}/v1/config`)).json()) as GatewayInfo
  const funder = await testnet.createFundedAccount()
  const commitmentKey = Keypair.random()
  const { channel, openHash } = await testnet.deployChannel({
    wasmHash: Buffer.from(info.contractWasmHash, 'hex'),
    funder,
    recipient: info.recipient,
    commitmentKey,
    depositBase: DEPOSIT,
    refundWaitingLedgers: REFUND_WAIT_LEDGERS,
  })
  console.log(`Opened ${channel} in ${openHash}`)

  const zeroSignatureHex = Buffer.from(commitmentKey.sign(commitmentBytes(channel, 0n))).toString('hex')
  const registration = { channelId: channel, openedTx: openHash, zeroSignatureHex }
  const { id } = (await post('/sessions', registration)) as { id: string }
  await post(`/sessions/${id}/chat`, { messages: [{ role: 'user', content: 'Say hello.' }] })

  const payer = Mppx.create({
    polyfill: false,
    methods: [
      stellar.channel({ commitmentKey, allowedChannels: [channel], network: 'stellar:testnet' }),
    ],
  })
  for (;;) {
    const start = performance.now()
    const response = await payer.fetch(`${GATEWAY}/v1/sessions/${id}/chunk`, { method: 'POST' })
    const chunk = (await response.json()) as { done?: boolean; text?: string; paidBase?: string }
    assert.equal(response.status, 200, JSON.stringify(chunk))
    if (chunk.done) break
    console.log(`${Math.round(performance.now() - start)} ms, ${chunk.paidBase} stroops: ${chunk.text}`)
  }

  const closed = (await post(`/sessions/${id}/close`)) as { closedTx: string; statement: unknown }
  const json = `${JSON.stringify(closed.statement, null, 2)}\n`
  parseStatement(json)
  await mkdir('.spike', { recursive: true })
  await writeFile(OUTPUT, json)
  console.log(`Closed in ${closed.closedTx}\nCheck it with: pnpm verify ${OUTPUT}`)
}

await main()
