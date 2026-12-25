import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runChat } from '@sachet/cli/chat'
import { createBuyer, fitHistory, readGatewayInfo, registerChannel, type PaidChunk } from '@sachet/cli/client'
import { NATIVE_TOKEN } from '@sachet/cli/testnet'
import { checkReceived, hasNotes, MAX_CHUNK_UNITS, parseStatement, verifyStatement } from '@sachet/core'
import { StrKey } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as t from './testing.js'

let gateway: Awaited<ReturnType<typeof t.startGateway>>
beforeEach(async () => {
  t.stubCommitmentKeyRead()
  gateway = await t.startGateway()
})
afterEach(async () => {
  await gateway.stop()
  vi.restoreAllMocks()
})

const register = (pricePer1kUnitsBase: bigint) =>
  registerChannel(gateway.root, { ...t.TERMS, pricePer1kUnitsBase }, t.buyer, t.channelId, t.registration.openedTx)

it('buys an answer and closes with a statement that verifies', async () => {
  const buyer = createBuyer(gateway.root, await register(1000n), t.buyer)
  const chunks: PaidChunk[] = []
  for await (const chunk of buyer.ask([{ role: 'user', content: 'hi' }])) chunks.push(chunk)
  expect(chunks).toMatchObject([
    { text: 'abcd', priceBase: 4n, paidBase: 4n },
    { text: 'ef', priceBase: 2n, paidBase: 6n },
  ])
  const { statement } = await buyer.close()
  const report = await verifyStatement(statement!, async () => gateway.chain.closeRecord())
  expect(report.ok).toBe(true)
  expect(hasNotes(report)).toBe(false)
  expect(checkReceived(statement!, chunks).problems).toEqual([])
})

it('refuses to sign for more than the agreed price', async () => {
  const session = await register(1000n)
  const buyer = createBuyer(gateway.root, { ...session, pricePer1kUnitsBase: 500n }, t.buyer)
  const answer = buyer.ask([{ role: 'user', content: 'hi' }])
  await expect(answer.next()).rejects.toMatchObject({ code: 'overpriced' })
  expect(gateway.store.latestVoucher(session.id)).toBeNull()
})

it('refuses a gateway that raised its price', async () => {
  // The session exists already, so the gateway answers with its own price.
  await register(1000n)
  await expect(register(999n)).rejects.toMatchObject({ code: 'price_changed' })
})

it('drops the oldest messages to fit the limit, but never the question', () => {
  const messages = ['aaaa', 'bbb', 'cc'].map((content) => ({ role: 'user' as const, content }))
  expect(fitHistory(messages, 100)).toHaveLength(3)
  expect(fitHistory(Array(300).fill(messages[2]), 8000)).toHaveLength(200)
  expect(fitHistory(messages, 5).map(({ content }) => content)).toEqual(['bbb', 'cc'])
  expect(fitHistory(messages, 1).map(({ content }) => content)).toEqual(['cc'])
})

it('chats in the terminal, retries a failed close and saves the statement', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'sachet-chat-'))
  const statementPath = join(folder, 'statement.json')
  const questions = ['hi', '', 'again', '/close']
  let output = ''
  gateway.chain.failNextClose = true
  await runChat(
    createBuyer(gateway.root, await register(1000n), t.buyer),
    { maxPromptChars: 8000, naira: null },
    {
      question: async () => questions.shift() ?? null,
      write: (text) => void (output += text),
      statementPath,
    },
  )
  const statement = parseStatement(await readFile(statementPath, 'utf8'))
  await rm(folder, { recursive: true })
  expect(output.match(/abcdef/g)).toHaveLength(2)
  expect(output).toContain('You paid 0.0000012 XLM')
  expect(output).not.toContain('does not match')
  expect((await verifyStatement(statement, async () => gateway.chain.closeRecord())).ok).toBe(true)
})

it('stops paying in the middle of an answer and still closes', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'sachet-chat-'))
  const stopping = new AbortController()
  let output = ''
  await runChat(
    createBuyer(gateway.root, await register(1000n), t.buyer),
    { maxPromptChars: 8000, naira: null },
    {
      question: async () => 'hi',
      write: (text) => {
        output += text
        if (text === 'abcd') stopping.abort()
      },
      statementPath: join(folder, 'statement.json'),
      signal: stopping.signal,
    },
  )
  await rm(folder, { recursive: true })
  expect(output).not.toContain('ef\n')
  expect(gateway.chain.closes).toMatchObject([{ amountBase: 4n }])
})

describe('the opening charge', () => {
  beforeEach(async () => {
    await gateway.stop()
    gateway = await t.startGateway({ env: { OPENING_FEE_BASE: '25' } })
  })
  afterEach(() => vi.unstubAllGlobals())
  const open = (openingFeeBase: bigint) =>
    registerChannel(gateway.root, { ...t.TERMS, openingFeeBase }, t.buyer, t.channelId, t.registration.openedTx)
  const hi = [{ role: 'user' as const, content: 'hi' }]

  it('is paid once, and the bill matches what arrived', async () => {
    const buyer = createBuyer(gateway.root, await open(25n), t.buyer)
    const chunks: PaidChunk[] = []
    for await (const chunk of buyer.ask(hi)) chunks.push(chunk)
    for await (const chunk of buyer.ask(hi)) chunks.push(chunk)
    expect(chunks.map(({ priceBase }) => priceBase)).toEqual([29n, 2n, 4n, 2n])
    const { statement } = await buyer.close()
    expect(checkReceived(statement!, chunks).problems).toEqual([])
  })

  it('is refused when it is higher than advertised', async () => {
    await open(25n)
    await expect(open(24n)).rejects.toMatchObject({ code: 'price_changed' })
  })

  it('cannot be asked for again on a later payment', async () => {
    const session = await open(25n)
    const answer = createBuyer(gateway.root, session, t.buyer).ask(hi)
    await answer.next()
    const real = gateway.store.getSession.bind(gateway.store)
    vi.spyOn(gateway.store, 'getSession').mockImplementation((id) => {
      const record = real(id)
      if (record) record.session.priceList.pricePer1kUnitsBase = 10_000n
      return record
    })
    await expect(answer.next()).rejects.toMatchObject({ code: 'overpriced' })
    expect(gateway.store.latestVoucher(session.id)).toMatchObject({ seq: 1, cumulativeBase: 29n })
  })

  it('is not doubled when the first payment is lost on the way', async () => {
    const real = globalThis.fetch
    let lose = true
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (lose && new Request(input, init).headers.has('authorization')) {
        lose = false
        throw new TypeError('connection lost')
      }
      return real(input, init)
    })
    const buyer = createBuyer(gateway.root, await open(25n), t.buyer)
    await expect(buyer.ask(hi).next()).rejects.toThrow('connection lost')
    expect((await buyer.ask(hi).next()).value).toMatchObject({ seq: 1, priceBase: 29n, paidBase: 29n })
  })
})

describe('a dishonest gateway', () => {
  /** Changes the gateway's successful answers on their way to the buyer. */
  const tamper = (path: string, change: (body: Record<string, unknown>) => void) => {
    const real = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await real(input, init)
      const url = input instanceof Request ? input.url : String(input)
      if (!response.ok || !url.endsWith(path)) return response
      const body = (await response.json()) as Record<string, unknown>
      change(body)
      return Response.json(body, { headers: response.headers })
    })
  }
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['sends fewer pieces than it charged for', { units: 1 }],
    ['sends no text', { text: '' }],
    ['claims four pieces for one letter', { text: 'a' }],
  ])('is caught when it %s', async (_name, change) => {
    const session = await register(1000n)
    tamper('/chunk', (body) => Object.assign(body, change))
    const answer = createBuyer(gateway.root, session, t.buyer).ask([{ role: 'user', content: 'hi' }])
    await expect(answer.next()).rejects.toMatchObject({ code: 'wrong_charge' })
  })

  it('is refused before any deposit when it sells too much at once', async () => {
    tamper('/config', (body) => Object.assign(body, { asset: NATIVE_TOKEN, chunkUnits: MAX_CHUNK_UNITS + 1 }))
    await expect(readGatewayInfo(gateway.root)).rejects.toMatchObject({ code: 'large_chunks' })
  })

  it('is refused when it raises the chunk size at registration', async () => {
    tamper('/sessions', (body) => Object.assign(body, { chunkUnits: 900 }))
    await expect(register(1000n)).rejects.toMatchObject({ code: 'chunk_size_changed' })
  })

  it('cannot take a deposit in one payment, even from a session saved before the limit', async () => {
    await gateway.stop()
    gateway = await t.startGateway({ upstream: t.fixedModel(Array<string>(900).fill('a')) })
    const session = { ...(await register(1000n)), chunkUnits: 900 }
    const real = gateway.store.getSession.bind(gateway.store)
    vi.spyOn(gateway.store, 'getSession').mockImplementation((id) => {
      const record = real(id)
      if (record) record.session.chunkUnits = 900
      return record
    })
    const answer = createBuyer(gateway.root, session, t.buyer).ask([{ role: 'user', content: 'hi' }])
    await expect(answer.next()).rejects.toMatchObject({ code: 'overpriced' })
    expect(gateway.store.latestVoucher(session.id)).toBeNull()
  })

  it('is caught when it claims a higher total', async () => {
    const session = await register(1000n)
    tamper('/chunk', (body) => {
      if (body['seq'] === 2) body['paidBase'] = '7'
    })
    const answer = createBuyer(gateway.root, session, t.buyer).ask([{ role: 'user', content: 'hi' }])
    await answer.next()
    await expect(answer.next()).rejects.toMatchObject({ code: 'wrong_charge' })
  })

  it('is caught when it bills for text it did not send', async () => {
    tamper('/chunk', (body) => {
      if (body['seq'] === 2) body['text'] = 'eX'
    })
    const buyer = createBuyer(gateway.root, await register(1000n), t.buyer)
    const chunks: PaidChunk[] = []
    for await (const chunk of buyer.ask([{ role: 'user', content: 'hi' }])) chunks.push(chunk)
    const { statement } = await buyer.close()
    expect((await verifyStatement(statement!, async () => gateway.chain.closeRecord())).ok).toBe(true)
    expect(checkReceived(statement!, chunks).problems).toEqual(['Piece 2 is billed for different text'])
  })

  it('is caught when it sends an unpaid piece at the last price', async () => {
    const session = await register(1000n)
    const real = globalThis.fetch
    let free = false
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input)
      if (!free || !url.endsWith('/chunk')) return real(input, init)
      return Response.json({ done: false, seq: 2, units: 4, text: 'free', paidBase: '8' })
    })
    const answer = createBuyer(gateway.root, session, t.buyer).ask([{ role: 'user', content: 'hi' }])
    await answer.next()
    free = true
    await expect(answer.next()).rejects.toMatchObject({ code: 'wrong_charge' })
  })

  it("is caught when it sends another session's bill", async () => {
    const buyer = createBuyer(gateway.root, await register(1000n), t.buyer)
    for await (const chunk of buyer.ask([{ role: 'user', content: 'hi' }])) void chunk
    tamper('/close', (body) => {
      const statement = body['statement'] as { session: { channelId: string } }
      statement.session.channelId = StrKey.encodeContract(Buffer.alloc(32, 9))
    })
    await expect(buyer.close()).rejects.toMatchObject({ code: 'wrong_statement' })
  })
})
