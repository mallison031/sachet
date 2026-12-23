/**
 * Runs a real session through a running gateway: open, chat, pay, close, save the statement.
 * Sends real testnet transactions from a throwaway account.
 *
 *   pnpm e2e --live    needs `pnpm stub-model` or a real model, and `pnpm dev:gateway`
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { serializeStatement } from '@sachet/core'
import { createBuyer, openSession, readGatewayInfo } from '@sachet/cli/client'
import * as testnet from '@sachet/cli/testnet'
import { Keypair } from '@stellar/stellar-sdk'

const GATEWAY = process.env['GATEWAY_URL'] ?? 'http://localhost:8787'
const DEPOSIT = 10_000_000n
const OUTPUT = '.spike/gateway-statement.json'

async function main(): Promise<void> {
  if (!process.argv.includes('--live')) {
    console.log('This sends real testnet transactions. Add --live to run it.')
    return
  }
  await testnet.assertTestnet()
  const info = await readGatewayInfo(GATEWAY)
  const funder = await testnet.createFundedAccount()
  const commitmentKey = Keypair.random()
  const session = await openSession(GATEWAY, info, { funder, commitmentKey }, DEPOSIT)
  console.log(`Opened ${session.channelId} in ${session.openedTx}`)

  const buyer = createBuyer(GATEWAY, session, commitmentKey)
  let start = performance.now()
  for await (const { text, paidBase } of buyer.ask([{ role: 'user', content: 'Say hello.' }])) {
    console.log(`${Math.round(performance.now() - start)} ms, ${paidBase} stroops: ${text}`)
    start = performance.now()
  }

  const { closedTx, statement } = await buyer.close()
  if (!statement) throw new Error('The gateway returned no statement')
  await mkdir('.spike', { recursive: true })
  await writeFile(OUTPUT, serializeStatement(statement))
  console.log(`Closed in ${closedTx}\nCheck it with: pnpm verify ${OUTPUT}`)
}

await main()
