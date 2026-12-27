import { writeFile } from 'node:fs/promises'
import { checkReceived, countCharacters, formatNaira, formatTokens, serializeProof, serializeStatement, type OverchargeProof } from '@sachet/core'
import { fitHistory, OverchargeError, type Buyer, type GatewayInfo, type Message, type PaidChunk } from './client.js'

const CLOSE_ATTEMPTS = 3

/** Where a chat reads questions from and writes to. */
export interface ChatIo {
  /** Resolves to the next question, or null when the person is done. */
  question: () => Promise<string | null>
  /** Writes text without a line break. */
  write: (text: string) => void
  statementPath: string
  /** Ends the chat early. The piece being paid for still arrives, then the session closes. */
  signal?: AbortSignal
}

/** Runs a paid conversation, then closes the session and saves its statement. */
export async function runChat(
  buyer: Buyer,
  info: Pick<GatewayInfo, 'maxPromptChars' | 'naira'>,
  io: ChatIo,
): Promise<void> {
  const messages: Message[] = []
  const received: PaidChunk[] = []
  const money = moneyIn(info)

  while (!io.signal?.aborted) {
    const content = (await io.question())?.trim()
    if (content === undefined || content === '/close') break
    if (content === '') continue
    messages.push({ role: 'user', content })
    let answer = ''
    let paid = 0n
    try {
      for await (const chunk of buyer.ask(fitHistory(messages, info.maxPromptChars))) {
        received.push(chunk)
        io.write(chunk.text)
        answer += chunk.text
        paid = chunk.paidBase
        if (io.signal?.aborted) break
      }
      if (paid > 0n) io.write(`\n[paid so far: ${money(paid)}]\n`)
    } catch (error) {
      if (error instanceof OverchargeError) received.push(error.chunk)
      io.write(`\n${error instanceof Error ? error.message : 'Something went wrong.'}\n`)
    }
    if (answer) messages.push({ role: 'assistant', content: answer })
  }

  await finishSession(buyer, received, info, io)
}

/**
 * Saves the proof as soon as a seller bills too much. After the session closes, the file also names
 * the closing transaction, so it can still be checked when the channel is too old to read.
 */
export function keepProof(buyer: Buyer, path: string, write: (text: string) => void): Buyer {
  let proof: OverchargeProof | null = null
  return {
    async *ask(messages) {
      try {
        yield* buyer.ask(messages)
      } catch (error) {
        if (error instanceof OverchargeError && !proof) {
          proof = error.proof
          await writeFile(path, serializeProof(proof))
          write(`\nYour proof is saved. Check it with: pnpm verify ${path}\n`)
        }
        throw error
      }
    },
    async close() {
      const closed = await buyer.close()
      if (proof && closed.closedTx) await writeFile(path, serializeProof({ ...proof, closedTx: closed.closedTx }))
      return closed
    },
  }
}

/** Closes the session, saves its statement and compares it with what arrived. */
export async function finishSession(
  buyer: Pick<Buyer, 'close'>,
  received: PaidChunk[],
  info: Pick<GatewayInfo, 'naira'>,
  io: Pick<ChatIo, 'write' | 'statementPath'>,
): Promise<void> {
  const money = moneyIn(info)
  io.write('Closing on Stellar...\n')
  const { closedTx, statement } = await closeWithRetry(buyer)
  if (!statement) return io.write('Closed. Nothing was paid, so there is no statement.\n')
  await writeFile(io.statementPath, serializeStatement(statement))
  io.write(`You paid ${money(statement.totals.paidBase)}\n`)
  io.write(`You got back ${money(statement.totals.refundedBase)}\n`)
  const { problems } = checkReceived(statement, received)
  if (problems.length > 0) io.write(`This bill does not match what arrived:\n${problems.map((line) => `  ${line}\n`).join('')}`)
  else io.write(`We counted the ${received.reduce((sum, { text }) => sum + countCharacters(text), 0)} characters you received. They match the bill.\n`)
  io.write(`Closed in ${closedTx}\nCheck the bill with: pnpm verify ${io.statementPath}\n`)
}

const moneyIn = ({ naira }: Pick<GatewayInfo, 'naira'>) => (amount: bigint) =>
  naira ? `about ${formatNaira(amount, naira.perToken)} (${formatTokens(amount)} XLM)` : `${formatTokens(amount)} XLM`

async function closeWithRetry(buyer: Pick<Buyer, 'close'>): ReturnType<Buyer['close']> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await buyer.close()
    } catch (error) {
      if (attempt === CLOSE_ATTEMPTS) throw error
    }
  }
}
