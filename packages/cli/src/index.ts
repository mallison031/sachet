import { formatTokens } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { runChat } from './chat.js'
import { createBuyer, openSession, readGatewayInfo } from './client.js'
import { readCloseFromHorizon } from './horizon.js'
import { openPrompt, stopGently } from './terminal.js'
import { assertTestnet, createFundedAccount } from './testnet.js'
import { EXIT, runVerify } from './verify.js'

const DEPOSIT = 10_000_000n
const STATEMENT_PATH = 'sachet-statement.json'

const [command, path] = process.argv.slice(2)
if (command === 'verify' && path) {
  process.exitCode = await runVerify(path, readCloseFromHorizon, console.log)
} else if (command === 'chat') {
  try {
    await chat()
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Something went wrong')
    process.exitCode = 1
  }
} else {
  console.error('Usage: pnpm verify <statement.json>\n       pnpm chat')
  process.exitCode = EXIT.unchecked
}

/** Opens a session with a throwaway testnet wallet and chats until /close or end of input. */
async function chat(): Promise<void> {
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
  console.log(`Channel ${session.channelId}\nAsk a question. Type /close to finish.`)

  const prompt = openPrompt(stopping.signal, interrupt)
  await runChat(createBuyer(url, session, commitmentKey), info, {
    question: prompt.question,
    write: (text) => void process.stdout.write(text),
    statementPath: STATEMENT_PATH,
    signal: stopping.signal,
  })
  prompt.close()
}
