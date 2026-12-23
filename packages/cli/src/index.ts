import { createInterface } from 'node:readline'
import { Keypair } from '@stellar/stellar-sdk'
import { runChat } from './chat.js'
import { createBuyer, openSession, readGatewayInfo } from './client.js'
import { readCloseFromHorizon } from './horizon.js'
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
  console.log('Opening a session with 1 test XLM. This takes a few seconds.')
  const commitmentKey = Keypair.random()
  const funder = await createFundedAccount()
  const session = await openSession(url, info, { funder, commitmentKey }, DEPOSIT)
  console.log(`Channel ${session.channelId}\nAsk a question. Type /close to finish.`)

  const input = createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' })
  let ended = false
  input.on('close', () => (ended = true))
  input.on('SIGINT', () => input.close())
  const lines = input[Symbol.asyncIterator]()
  await runChat(createBuyer(url, session, commitmentKey), info, {
    question: async () => {
      // Piped input can end while answers are still arriving.
      if (!ended) input.prompt()
      const { value, done } = (await lines.next()) as IteratorResult<string, undefined>
      return done ? null : value
    },
    write: (text) => void process.stdout.write(text),
    statementPath: STATEMENT_PATH,
  })
  input.close()
}
