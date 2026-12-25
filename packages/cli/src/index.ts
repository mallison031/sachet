import { randomBytes } from 'node:crypto'
import { formatTokens } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { finishSession, runChat } from './chat.js'
import { createBuyer, openSession, readGatewayInfo, type PaidChunk } from './client.js'
import { readCloseFromHorizon } from './horizon.js'
import { createProxy } from './proxy.js'
import { openPrompt, stopGently } from './terminal.js'
import { assertTestnet, createFundedAccount } from './testnet.js'
import { EXIT, runVerify } from './verify.js'

const DEPOSIT = 10_000_000n
const STATEMENT_PATH = 'sachet-statement.json'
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
  console.error('Usage: pnpm verify <statement.json>\n       pnpm chat\n       pnpm proxy')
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
  const commitmentKey = Keypair.random()
  const funder = await createFundedAccount()
  const session = await openSession(url, info, { funder, commitmentKey }, DEPOSIT)
  console.log(`Channel ${session.channelId}`)
  const io = { write: (text: string) => void process.stdout.write(text), statementPath: STATEMENT_PATH }
  return { info, buyer: createBuyer(url, session, commitmentKey), signal: stopping.signal, interrupt, io }
}

/** Chats until /close or end of input. */
async function chat(): Promise<void> {
  const { info, buyer, signal, interrupt, io } = await start()
  console.log('Ask a question. Type /close to finish.')
  const prompt = openPrompt(signal, interrupt)
  await runChat(buyer, info, { ...io, question: prompt.question, signal })
  prompt.close()
}

/** Sells answers to AI apps on this computer until Ctrl+C, paying from one session. */
async function proxy(): Promise<void> {
  const { info, buyer, signal, io } = await start()
  const received: PaidChunk[] = []
  const apiKey = `sachet-${randomBytes(16).toString('hex')}`
  const server = createProxy({ buyer, info, apiKey, onPaid: (chunk) => received.push(chunk) })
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
    await finishSession(buyer, received, info, io)
  }
}
