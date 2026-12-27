import { randomBytes } from 'node:crypto'
import { formatTokens, minimumDeposit } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { finishSession, keepProof, runChat } from './chat.js'
import { createBuyer, openSession, readGatewayInfo } from './client.js'
import { readCloseFromHorizon } from './horizon.js'
import { createProxy } from './proxy.js'
import { createRenewingBuyer, requireSameOffer } from './renew.js'
import { openPrompt, stopGently } from './terminal.js'
import { assertTestnet, createFundedAccount } from './testnet.js'
import { EXIT, runVerify } from './verify.js'

const DEPOSIT = 10_000_000n
const STATEMENT_PATH = 'sachet-statement.json'
const PROOF_PATH = 'sachet-proof.json'
const PROXY_PORT = Number(process.env['PROXY_PORT'] || 8788)

const [command, path] = process.argv.slice(2)
if (command === 'verify' && path) {
  process.exitCode = await runVerify(path, readCloseFromHorizon, console.log)
} else if (command === 'chat' || command === 'proxy') {
  try {
    await (command === 'chat' ? chat() : proxy())
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Something went wrong')
    process.exitCode = 1
  }
} else {
  console.error('Usage: pnpm verify <statement.json or proof.json>\n       pnpm chat\n       pnpm proxy')
  process.exitCode = EXIT.unchecked
}

/** Opens a session with a throwaway testnet wallet. Stopping the program aborts `signal`. */
async function start() {
  const url = process.env['GATEWAY_URL'] ?? 'http://localhost:8787'
  const info = await readGatewayInfo(url)
  await assertTestnet()
  const stopping = new AbortController()
  const interrupt = stopGently(() => {
    console.log('\nClosing first, so you get your change. Press Ctrl+C again to quit without it.')
    stopping.abort()
  })
  // The terminal window may be gone while the session is still closing.
  process.stdout.on('error', () => undefined)
  console.log('Opening a session with 1 test XLM. This takes a few seconds.')
  if (info.openingFeeBase) {
    console.log(`Your first payment includes ${formatTokens(info.openingFeeBase)} XLM for closing the session on Stellar.`)
  }
  if (info.modelHost) console.log(`Your questions are sent to ${info.modelHost}, which runs the model. Do not type anything private.`)
  const funder = await createFundedAccount()
  const io = { write: (text: string) => void process.stdout.write(text), statementPath: STATEMENT_PATH }
  const open = async (depositBase: bigint) => {
    const commitmentKey = Keypair.random()
    const session = await openSession(url, info, { funder, commitmentKey }, depositBase)
    console.log(`Channel ${session.channelId}`)
    return keepProof(createBuyer(url, session, commitmentKey), PROOF_PATH, io.write)
  }
  const buyer = await open(DEPOSIT)
  const reopen = async (depositBase: bigint) => {
    requireSameOffer(info, await readGatewayInfo(url))
    return open(depositBase)
  }
  return { info, buyer, reopen, signal: stopping.signal, interrupt, io }
}

/** Chats until /close or end of input. */
async function chat(): Promise<void> {
  const { info, buyer, signal, interrupt, io } = await start()
  console.log('Ask a question. Type /close to finish.')
  const prompt = openPrompt(signal, interrupt)
  await runChat(buyer, info, { ...io, question: prompt.question, signal })
  prompt.close()
}

/** Sells answers to AI apps on this computer until Ctrl+C, never spending more than one deposit. */
async function proxy(): Promise<void> {
  const { info, buyer: first, reopen, signal, io } = await start()
  let bills = 0
  const buyer = createRenewingBuyer({
    buyer: first,
    depositBase: DEPOSIT,
    minimumBase: minimumDeposit(info.chunkUnits, info),
    open: (leftBase) => {
      console.log(`The gateway closed the idle session. Opening another with the ${formatTokens(leftBase)} XLM that was left.`)
      return reopen(leftBase)
    },
    finish: (closing, received) => {
      bills++
      const statementPath = bills === 1 ? STATEMENT_PATH : STATEMENT_PATH.replace('.json', `-${bills}.json`)
      return finishSession(closing, received, info, { ...io, statementPath })
    },
  })
  const apiKey = `sachet-${randomBytes(16).toString('hex')}`
  const server = createProxy({ buyer, info, apiKey })
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(PROXY_PORT, '127.0.0.1', resolve)
    })
    console.log(`In your AI app, choose an OpenAI-compatible provider and enter:
  Address  http://127.0.0.1:${PROXY_PORT}/v1
  API key  ${apiKey}
  Model    ${info.model}
Your app cannot spend more than the 1 test XLM deposit. Press Ctrl+C to finish and get your change.`)
    if (!signal.aborted) await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
  } finally {
    server.closeAllConnections()
    server.close()
    await buyer.stop()
  }
}
