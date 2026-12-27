import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { keepProof, runChat } from '@sachet/cli/chat'
import { createBuyer, fitHistory, readGatewayInfo, registerChannel, type OverchargeError, type PaidChunk } from '@sachet/cli/client'
import { NATIVE_TOKEN } from '@sachet/cli/testnet'
import { checkProof, checkReceived, fingerprint, hasNotes, MAX_CHUNK_UNITS, parseProof, parseStatement, verifyStatement } from '@sachet/core'
import { StrKey } from '@stellar/stellar-sdk'
import { Challenge } from 'mppx'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readVoucherAmount } from './paywall.js'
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

/** Waits between reconnections, kept short for tests. */
const SOON = [1, 1, 1]
const urlOf = (input: RequestInfo | URL) => (input instanceof Request ? input.url : String(input))
const isPayment = (input: RequestInfo | URL, init?: RequestInit) => new Request(input, init).headers.has('authorization')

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
      if (lose && isPayment(input, init)) {
        lose = false
        throw new TypeError('connection lost')
      }
      return real(input, init)
    })
    const session = await open(25n)
    const buyer = createBuyer(gateway.root, session, t.buyer, undefined, SOON)
    expect((await buyer.ask(hi).next()).value).toMatchObject({ seq: 1, priceBase: 29n, paidBase: 29n })
    expect(lose).toBe(false)
    expect(gateway.store.latestVoucher(session.id)).toMatchObject({ seq: 1, cumulativeBase: 29n })
  })
})

describe('a dropped connection', () => {
  const hi = [{ role: 'user' as const, content: 'hi' }]
  const offline = () => {
    throw new TypeError('connection lost')
  }
  /** Lets the gateway take the chosen payment, then changes what comes back. */
  const loseReply = (which: number, lost: (response: Response) => Response, resend?: () => Response) => {
    const real = globalThis.fetch
    let payments = 0
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (resend && urlOf(input).endsWith('/last-chunk')) return resend()
      const paying = isPayment(input, init)
      const response = await real(input, init)
      return paying && ++payments === which ? lost(response) : response
    })
  }
  const collect = async (answer: AsyncGenerator<PaidChunk>, chunks: PaidChunk[]) => {
    for await (const chunk of answer) chunks.push(chunk)
  }
  const nothingToResend = () => Response.json({ code: 'nothing_to_resend', message: 'none' }, { status: 404 })
  const connect = async () => createBuyer(gateway.root, await register(1000n), t.buyer, undefined, SOON)
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['the first reply is lost', 1, offline],
    ['the last reply is lost', 2, offline],
    ['a reply is cut off halfway', 1, () => new Response('{"done":fal')],
    ['a proxy answers instead', 1, () => new Response('<html>', { status: 502 })],
  ])('costs nothing when %s', async (_name, which, lost) => {
    loseReply(which, lost)
    const buyer = await connect()
    const chunks: PaidChunk[] = []
    await collect(buyer.ask(hi), chunks)
    await collect(buyer.ask(hi), chunks)
    expect(chunks.map(({ text, paidBase }) => [text, paidBase])).toEqual([
      ['abcd', 4n],
      ['ef', 6n],
      ['abcd', 10n],
      ['ef', 12n],
    ])
    const { statement } = await buyer.close()
    expect(checkReceived(statement!, chunks).problems).toEqual([])
  })

  it('costs nothing when the browser sends the same payment again by itself', async () => {
    const real = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init)
      if (request.headers.has('authorization')) await real(request.clone())
      return real(request)
    })
    const buyer = await connect()
    const chunks: PaidChunk[] = []
    await collect(buyer.ask(hi), chunks)
    expect(chunks.map(({ text, paidBase }) => [text, paidBase])).toEqual([['abcd', 4n], ['ef', 6n]])
    const { statement } = await buyer.close()
    expect(checkReceived(statement!, chunks).problems).toEqual([])
  })

  it('costs nothing when the end of the answer is lost', async () => {
    const real = globalThis.fetch
    let lost = 0
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await real(input, init)
      if (lost > 0 || !urlOf(input).endsWith('/chunk') || !(await response.clone().text()).includes('"done":true')) return response
      lost++
      return offline()
    })
    const chunks: PaidChunk[] = []
    await collect((await connect()).ask(hi), chunks)
    expect(lost).toBe(1)
    expect(chunks.map(({ text }) => text)).toEqual(['abcd', 'ef'])
  })

  it('that stays down gives up, and the next question still works', async () => {
    const real = globalThis.fetch
    let isDown = false
    let hasDropped = false
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (isDown) offline()
      const paying = isPayment(input, init)
      const response = await real(input, init)
      if (paying && !hasDropped) {
        isDown = hasDropped = true
        offline()
      }
      return response
    })
    // The payment library keeps the fetch it finds when the buyer is made.
    const buyer = await connect()
    await expect(buyer.ask(hi).next()).rejects.toThrow('connection lost')
    isDown = false
    const chunks: PaidChunk[] = []
    await collect(buyer.ask(hi), chunks)
    expect(chunks.map(({ paidBase }) => paidBase)).toEqual([8n, 10n])
  })

  it.each([
    ['in the middle', 1, 4n],
    ['at the end', 2, 6n],
  ])('never pays for another piece when one is gone for good %s', async (_name, which, paid) => {
    loseReply(which, offline, nothingToResend)
    const session = await register(1000n)
    const buyer = createBuyer(gateway.root, session, t.buyer, undefined, SOON)
    await expect(collect(buyer.ask(hi), [])).rejects.toMatchObject({ code: 'lost_piece' })
    expect(gateway.store.latestVoucher(session.id)?.cumulativeBase).toBe(paid)
  })

  it('cannot be used to win extra payments by reporting slightly less than was paid', async () => {
    const real = globalThis.fetch
    const signed: bigint[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (urlOf(input).endsWith('/last-chunk')) return nothingToResend()
      if (isPayment(input, init)) {
        signed.push(readVoucherAmount(new Request(input, init))!)
        return offline()
      }
      const response = await real(input, init)
      if (response.status !== 402 || signed.length === 0) return response
      const challenge = Challenge.fromResponse(response)
      const methodDetails = { ...(challenge.request['methodDetails'] as object), cumulativeAmount: `${signed.at(-1)! - 1n}` }
      const changed = Challenge.serialize({ ...challenge, request: { ...challenge.request, methodDetails } })
      return new Response(null, { status: 402, headers: { 'www-authenticate': changed } })
    })
    const buyer = await connect()
    await expect(buyer.ask(hi).next()).rejects.toMatchObject({ code: 'lost_piece' })
    expect(signed).toEqual([4n])
  })

  it.each([
    ['text', { text: 'a' }],
    ['units', { units: 3 }],
    ['total', { paidBase: '5' }],
  ])('does not let the gateway change the %s of the piece it sends again', async (_name, change) => {
    const line = { seq: 1, units: 4, textSha256: fingerprint('abcd'), priceBase: 4n, cumulativeBase: 4n }
    const piece = { done: false, seq: 1, units: 4, text: 'abcd', paidBase: '4', sellerSignatureHex: t.signAsSeller(line) }
    loseReply(1, offline, () => Response.json({ ...piece, ...change }))
    await expect((await connect()).ask(hi).next()).rejects.toMatchObject({ code: 'wrong_charge' })
  })

  it('leads to a resend only of a paid piece of the current answer', async () => {
    const id = await gateway.register()
    const resend = async () => fetch(`${gateway.url}/sessions/${id}/last-chunk`)
    await gateway.say(id)
    expect((await resend()).status).toBe(404)
    await gateway.buy(id)
    const response = await resend()
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ done: false, seq: 1, units: 4, text: 'abcd', paidBase: '4', sellerSignatureHex: expect.stringMatching(/^[0-9a-f]{128}$/) })
    await gateway.say(id)
    expect((await resend()).status).toBe(404)
    expect((await fetch(`${gateway.url}/sessions/unknown/last-chunk`)).status).toBe(404)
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
    ['claims four characters for one letter', { text: 'a' }],
    ['claims one character too many', { text: 'abc' }],
    ['counts an emoji twice', { text: 'ab🙂' }],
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

  it.each([['another unit', 'one word'], ['no unit', undefined]])('is refused before any deposit when it names %s', async (_name, unitDefinition) => {
    tamper('/config', (body) => Object.assign(body, { asset: NATIVE_TOKEN, unitDefinition }))
    await expect(readGatewayInfo(gateway.root)).rejects.toMatchObject({ code: 'unknown_unit' })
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

  const hi = [{ role: 'user' as const, content: 'hi' }]
  /** A buyer whose seller changes each piece on the way. The payment library keeps the first fetch it sees, so the change comes first. */
  const buyFrom = async (change: (body: Record<string, unknown>) => void, more: object = {}) => {
    const session = { ...(await register(1000n)), ...more }
    tamper('/chunk', change)
    return createBuyer(gateway.root, session, t.buyer)
  }
  /** Sends less text than was paid for, and signs the claim with the seller's own key. */
  const overcharge = (body: Record<string, unknown>) => {
    const line = { seq: Number(body['seq']), units: 4, textSha256: fingerprint('ab'), priceBase: 4n, cumulativeBase: 4n }
    Object.assign(body, { text: 'ab', sellerSignatureHex: t.signAsSeller(line) })
  }

  it('leaves the buyer with proof when it signs a padded count, and sells nothing more', async () => {
    let sold = 0
    const buyer = await buyFrom((body) => {
      sold++
      overcharge(body)
    })
    const error = await buyer.ask(hi).next().catch((caught: unknown) => caught)
    expect(error).toMatchObject({ code: 'wrong_charge', message: expect.stringContaining('billed 4 characters but sent 2') as string })
    const report = await checkProof((error as OverchargeError).proof, async () => t.TERMS.recipient)
    expect(report).toMatchObject({ isProven: true, billed: 4, received: 2 })

    await expect(buyer.ask(hi).next()).rejects.toMatchObject({ code: 'wrong_charge' })
    expect(sold).toBe(1)
  })

  it.each([
    ['no signature', undefined],
    ['nonsense for a signature', 'ab'.repeat(64)],
    ['a signature for another count', t.signAsSeller({ seq: 1, units: 3, textSha256: fingerprint('abcd'), priceBase: 4n, cumulativeBase: 4n })],
  ])('is stopped when it sends %s', async (_name, sellerSignatureHex) => {
    const buyer = await buyFrom((body) => Object.assign(body, { sellerSignatureHex }))
    await expect(buyer.ask(hi).next()).rejects.toMatchObject({ code: 'unsigned_piece' })
    await expect(buyer.ask(hi).next()).rejects.toMatchObject({ code: 'unsigned_piece' })
  })

  it('is caught at once when it sends text it did not sign for', async () => {
    const buyer = await buyFrom((body) => {
      if (body['seq'] === 2) body['text'] = 'eX'
    })
    const answer = buyer.ask(hi)
    await answer.next()
    await expect(answer.next()).rejects.toMatchObject({ code: 'unsigned_piece' })
  })

  it('is refused before any deposit when it does not sign its pieces', async () => {
    tamper('/config', (body) => Object.assign(body, { asset: NATIVE_TOKEN, pieceSignature: undefined }))
    await expect(readGatewayInfo(gateway.root)).rejects.toMatchObject({ code: 'unsigned_pieces' })
  })

  it('still sells to a session saved before sellers signed', async () => {
    const buyer = await buyFrom((body) => void delete body['sellerSignatureHex'], { recipient: undefined })
    expect(await buyer.ask(hi).next()).toMatchObject({ value: { text: 'abcd' } })
  })

  it('leaves a proof file in the terminal, which names the closing transaction later', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'sachet-proof-'))
    const proofPath = join(folder, 'proof.json')
    let output = ''
    const write = (text: string) => void (output += text)
    const questions = ['hi', '/close']
    const io = { question: async () => questions.shift() ?? null, write, statementPath: join(folder, 'bill.json') }
    await runChat(keepProof(await buyFrom(overcharge), proofPath, write), { maxPromptChars: 8000, naira: null }, io)
    const proof = parseProof(await readFile(proofPath, 'utf8'))
    await rm(folder, { recursive: true })
    expect(proof).toMatchObject({ text: 'ab', piece: { units: 4 }, seller: t.TERMS.recipient, closedTx: t.CLOSE_TX })
    expect(output).toContain(`pnpm verify ${proofPath}`)
    expect(output).toContain('Piece 1 is billed as 4 characters, but holds 2')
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
