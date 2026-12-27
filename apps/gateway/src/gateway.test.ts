import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fingerprint, isPieceSignatureValid, parseStatement, PIECE_SIGNATURE, UNIT_DEFINITION, verifyStatement } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as t from './testing.js'
import { ModelBusyError, type Upstream } from './upstream.js'

type Gateway = Awaited<ReturnType<typeof t.startGateway>>
const running: Gateway[] = []
const start = async (options?: t.GatewayOptions) => {
  const gateway = await t.startGateway(options)
  running.push(gateway)
  return gateway
}
const read = async (response: Response) =>
  ({ status: response.status, ...((await response.json()) as Record<string, unknown>) })

beforeEach(t.stubCommitmentKeyRead)
afterEach(async () => {
  for (const gateway of running.splice(0)) await gateway.stop()
  vi.restoreAllMocks()
})

describe('a full session', () => {
  it('sells an answer chunk by chunk, closes, and gives a statement that verifies', async () => {
    const gateway = await start()
    const id = await gateway.register()
    expect((await gateway.say(id)).status).toBe(202)
    expect(await read(await gateway.buy(id))).toMatchObject({ seq: 1, units: 4, text: 'abcd', paidBase: '4' })
    expect(await read(await gateway.buy(id))).toMatchObject({ seq: 2, units: 2, text: 'ef', paidBase: '6' })
    expect(await read(await gateway.buy(id))).toMatchObject({ status: 200, done: true })

    // A second question continues the same running total.
    await gateway.say(id)
    expect(await read(await gateway.buy(id))).toMatchObject({ seq: 3, paidBase: '10' })

    expect(await read(await gateway.post(`/sessions/${id}/close`))).toMatchObject({ closedTx: t.CLOSE_TX })
    expect(gateway.chain.closes).toMatchObject([{ amountBase: 10n }])
    const json = await (await fetch(`${gateway.url}/sessions/${id}/statement`)).text()
    const report = await verifyStatement(parseStatement(json), async () => gateway.chain.closeRecord())
    expect(report.checks.flatMap(({ problems }) => problems)).toEqual([])
  })

  it('never sends text with the price', async () => {
    const gateway = await start()
    const id = await gateway.register()
    await gateway.say(id)
    const unpaid = await gateway.post(`/sessions/${id}/chunk`)
    expect(unpaid.status).toBe(402)
    expect(await unpaid.text()).not.toContain('abcd')
  })

  it.each([
    ['a long piece', ['abcdefghi'], ['abcd', 'efgh', 'i']],
    ['short and long pieces', ['a', 'bcdef', 'g'], ['abcd', 'efg']],
    ['an emoji on the edge of a payment', ['abc🙂', '🙂d'], ['abc🙂', '🙂d']],
    ['an emoji the model sent in two halves', ['abc\ud83d', '\ude42d'], ['abc🙂', 'd']],
    ['Yoruba and Japanese', ['ẹ\u0300kọ́', '日本語'], undefined],
  ])('charges for each character of %s', async (_name, pieces, sold) => {
    const gateway = await start({ upstream: t.fixedModel(pieces) })
    const id = await gateway.register()
    await gateway.say(id)
    const got: string[] = []
    let total = 0
    for (;;) {
      const chunk: Record<string, unknown> = await read(await gateway.buy(id))
      if (chunk['done']) break
      const text = String(chunk['text'])
      total += [...text].length
      expect(chunk).toMatchObject({ units: [...text].length, paidBase: `${total}` })
      got.push(text)
    }
    expect(got.join('')).toBe(pieces.join(''))
    if (sold) expect(got).toEqual(sold)
  })

  it('does not sell in a session that agreed to another unit, but closes it', async () => {
    const gateway = await start()
    const id = await gateway.register()
    await gateway.say(id)
    await gateway.buy(id)
    const real = gateway.store.getSession.bind(gateway.store)
    vi.spyOn(gateway.store, 'getSession').mockImplementation((key) => {
      const record = real(key)
      if (record) record.session.priceList.unitDefinition = 'one streamed piece of text from the model'
      return record
    })
    expect(await read(await gateway.say(id))).toMatchObject({ status: 409, code: 'old_unit' })
    expect(await read(await gateway.post(`/sessions/${id}/close`))).toMatchObject({ closedTx: t.CLOSE_TX })
    expect(gateway.chain.closes).toMatchObject([{ amountBase: 4n }])
  })

  it('stays exact over 200 chunks', async () => {
    const chain = new t.FakeChain((await start()).chain.info.asset)
    chain.info.depositedBase = 10_000n
    const gateway = await start({ chain, upstream: t.fixedModel(Array<string>(800).fill('x')) })
    const id = await gateway.register()
    await gateway.say(id)
    for (let index = 0; index < 200; index++) expect((await gateway.buy(id)).status).toBe(200)
    expect(gateway.store.latestVoucher(id)).toMatchObject({ seq: 200, cumulativeBase: 800n })
  })
})

describe('vouchers', () => {
  const pay = async (gateway: Gateway, id: string, amount: bigint) => {
    const url = `${gateway.url}/sessions/${id}/chunk`
    const challenge = await fetch(url, { method: 'POST' })
    const authorization = await gateway.payer.createCredential(challenge, { cumulativeAmount: `${amount}` })
    return () => fetch(url, { method: 'POST', headers: { authorization } })
  }

  it.each([3n, 5n])('refuses a voucher for %s when 4 is due', async (amount) => {
    const gateway = await start()
    const id = await gateway.register()
    await gateway.say(id)
    const send = await pay(gateway, id, amount)
    expect(await read(await send())).toMatchObject({ status: 400, code: 'wrong_voucher' })
    expect(gateway.store.latestVoucher(id)).toBeNull()
  })

  it('refuses a replay, and sells one chunk when the same voucher arrives twice at once', async () => {
    const gateway = await start()
    const id = await gateway.register()
    await gateway.say(id)
    const send = await pay(gateway, id, 4n)
    const statuses = (await Promise.all([send(), send()])).map(({ status }) => status)
    expect(statuses.sort()).toEqual([200, 400])
    expect(gateway.store.vouchers(id)).toHaveLength(1)
  })
})

describe('registration', () => {
  it('returns the same session for the same channel', async () => {
    const gateway = await start()
    expect(await gateway.register()).toBe(await gateway.register())
  })

  it('refuses someone who does not hold the commitment key', async () => {
    const gateway = await start()
    const zeroSignatureHex = t.sign(0n, Keypair.random())
    const response = await gateway.post('/sessions', { ...t.registration, zeroSignatureHex })
    expect(await read(response)).toMatchObject({ status: 403, code: 'bad_proof' })
  })

  it.each([
    ['wrong_recipient', { recipient: Keypair.random().publicKey() }],
    ['wrong_asset', { asset: t.channelId }],
    ['channel_used', { closeStarted: true }],
    ['channel_used', { withdrawnBase: 1n }],
    ['no_deposit', { depositedBase: 0n }],
    ['deposit_too_small', { depositedBase: 3n }],
    ['deposit_too_large', { depositedBase: 10n ** 12n }],
    ['refund_wait_too_short', { refundWaitLedgers: 5 }],
  ])('refuses a channel with %s', async (code, change) => {
    const gateway = await start()
    Object.assign(gateway.chain.info, change)
    expect(await read(await gateway.post('/sessions', t.registration))).toMatchObject({ status: 422, code })
  })

  it('refuses a buyer who signed other prices, or did not sign', async () => {
    const gateway = await start()
    const { termsSignatureHex, ...unsigned } = t.registration
    const response = await gateway.post('/sessions', { ...unsigned, termsSignatureHex: `00${termsSignatureHex.slice(2)}` })
    expect(await read(response)).toMatchObject({ status: 409, code: 'terms_changed' })
    expect(await read(await gateway.post('/sessions', unsigned))).toMatchObject({ status: 400 })
  })

  it('refuses to start with chunks that buyers would not accept', async () => {
    await expect(t.startGateway({ env: { CHUNK_UNITS: '65' } })).rejects.toThrow('CHUNK_UNITS')
  })

  it('refuses a wrong opening transaction', async () => {
    const gateway = await start()
    const response = await gateway.post('/sessions', { ...t.registration, openedTx: 'bb'.repeat(32) })
    expect(await read(response)).toMatchObject({ code: 'wrong_open_transaction' })
  })
})

describe('limits', () => {
  it('stops at the deposit and still closes', async () => {
    const gateway = await start()
    gateway.chain.info.depositedBase = 5n
    const id = await gateway.register()
    await gateway.say(id)
    expect((await gateway.buy(id)).status).toBe(200)
    expect(await read(await gateway.buy(id))).toMatchObject({ status: 403, code: 'spend_limit' })
    await gateway.post(`/sessions/${id}/close`)
    expect(gateway.chain.closes).toMatchObject([{ amountBase: 4n }])
  })

  it('stops at the session spending cap', async () => {
    const gateway = await start({ env: { MAX_SESSION_SPEND_BASE: '3' } })
    const id = await gateway.register()
    await gateway.say(id)
    expect(await read(await gateway.buy(id))).toMatchObject({ code: 'spend_limit' })
  })

  it('refuses long prompts and repeated unpaid answers', async () => {
    const gateway = await start({ env: { MAX_PROMPT_CHARS: '10' } })
    const id = await gateway.register()
    expect((await gateway.say(id, 'x'.repeat(11))).status).toBe(413)
    for (let index = 0; index < 5; index++) expect((await gateway.say(id)).status).toBe(202)
    expect((await gateway.say(id)).status).toBe(429)
  })

  it('enforces the hosted model cap before calling the model', async () => {
    const env = { HOSTED_UNIT_CAP: '1030', MAX_UNITS_PER_REQUEST: '1024' }
    const gateway = await start({ env })
    const id = await gateway.register()
    expect((await gateway.say(id)).status).toBe(202)
    expect(await read(await gateway.say(id))).toMatchObject({ status: 503, code: 'model_budget_spent' })
  })

  describe('the daily model budget', () => {
    const day = '2026-12-26'
    // One question of 5 characters reserves 5 + 10.
    const env = { HOSTED_UNIT_CAP: '30', MAX_UNITS_PER_REQUEST: '10' }
    const counted = (used?: number): Upstream =>
      async function* () {
        yield* ['a', 'b', 'c', 'd', 'e', 'f']
        return used
      }
    beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${day}T23:59:00Z`) }))
    afterEach(() => void vi.useRealTimers())

    it('counts only what a finished answer used', async () => {
      const gateway = await start({ env, upstream: counted(9) })
      const id = await gateway.register()
      await gateway.say(id)
      expect(gateway.store.hostedUnits(day)).toBe(15)
      await gateway.buy(id)
      await gateway.buy(id)
      expect(gateway.store.hostedUnits(day)).toBe(9)
    })

    it('counts the most it could be when the model does not say, or the answer is stopped', async () => {
      const gateway = await start({ env, upstream: counted() })
      const id = await gateway.register()
      await gateway.say(id)
      await gateway.buy(id)
      await gateway.buy(id)
      expect(gateway.store.hostedUnits(day)).toBe(15)
      await gateway.say(id)
      await gateway.buy(id)
      await gateway.post(`/sessions/${id}/close`)
      expect(gateway.store.hostedUnits(day)).toBe(30)
    })

    it('counts the most it could be when the model fails, and nothing when it turns the question away', async () => {
      let error = new Error('broken')
      const gateway = await start({
        env,
        // eslint-disable-next-line require-yield -- this model fails before its first piece
        upstream: async function* () {
          throw error
        },
      })
      const id = await gateway.register()
      await gateway.say(id)
      await gateway.buy(id)
      expect(gateway.store.hostedUnits(day)).toBe(15)
      error = new ModelBusyError(null)
      await gateway.say(id)
      await gateway.buy(id)
      expect(gateway.store.hostedUnits(day)).toBe(15)
    })

    it('starts again the next day, and corrects the day a question was asked', async () => {
      const gateway = await start({ env, upstream: counted(9) })
      const id = await gateway.register()
      await gateway.say(id)
      await gateway.say(id)
      expect(await read(await gateway.say(id))).toMatchObject({ status: 503, code: 'model_budget_spent' })
      vi.setSystemTime(new Date('2026-12-27T00:00:10Z'))
      await gateway.buy(id)
      await gateway.buy(id)
      expect(gateway.store.hostedUnits(day)).toBe(24)
      expect(gateway.store.hostedUnits('2026-12-27')).toBe(0)
      expect((await gateway.say(id)).status).toBe(202)
      expect(gateway.store.hostedUnits('2026-12-27')).toBe(15)
    })

    it('never passes the limit when questions arrive together', async () => {
      const gateway = await start({ env: { ...env, HOSTED_UNIT_CAP: '40' }, upstream: counted(9) })
      const id = await gateway.register()
      const statuses = (await Promise.all([1, 2, 3, 4].map(() => gateway.say(id)))).map(({ status }) => status)
      expect(statuses.sort()).toEqual([202, 202, 503, 503])
      expect(gateway.store.hostedUnits(day)).toBe(30)
    })
  })

  it('drops an answer nobody is reading, but keeps the session open', async () => {
    const gateway = await start({ env: { CHUNK_TIMEOUT_MS: '30' } })
    const id = await gateway.register()
    await gateway.say(id)
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(await read(await gateway.buy(id))).toMatchObject({ code: 'no_answer' })
    expect((await gateway.say(id)).status).toBe(202)
  })
})

describe('failures', () => {
  it('does not charge when the model fails', async () => {
    const gateway = await start({
      // eslint-disable-next-line require-yield -- this model fails before its first piece
      upstream: async function* () {
        throw new Error('secret detail')
      },
    })
    const id = await gateway.register()
    await gateway.say(id)
    const response = await gateway.buy(id)
    const text = await response.text()
    expect(response.status).toBe(502)
    expect(text).not.toContain('secret detail')
    expect(gateway.store.latestVoucher(id)).toBeNull()
  })

  it('says so, and does not charge, when the model is at its limit', async () => {
    const gateway = await start({
      // eslint-disable-next-line require-yield -- this model refuses before its first piece
      upstream: async function* () {
        throw new ModelBusyError(700)
      },
    })
    const id = await gateway.register()
    await gateway.say(id)
    const refused = await read(await gateway.buy(id))
    const message = 'The AI has reached its limit. You were not charged. Try again in about 12 minutes.'
    expect(refused).toMatchObject({ status: 503, code: 'model_busy', message })
    expect(gateway.store.latestVoucher(id)).toBeNull()
  })

  it('refunds an unused session without a statement', async () => {
    const gateway = await start()
    const id = await gateway.register()
    const closed = await read(await gateway.post(`/sessions/${id}/close`))
    expect(closed).toMatchObject({ closedTx: t.CLOSE_TX, statement: null })
    expect(gateway.chain.closes).toMatchObject([
      { amountBase: 0n, signatureHex: t.registration.zeroSignatureHex },
    ])
  })

  it('closes with the highest voucher when the funder starts a close', async () => {
    const gateway = await start()
    const id = await gateway.register()
    await gateway.say(id)
    await gateway.buy(id)
    await gateway.sessions.settleStartedCloses()
    expect(gateway.chain.closes).toHaveLength(0)
    gateway.chain.closeStarted = true
    await gateway.sessions.settleStartedCloses()
    expect(gateway.chain.closes).toMatchObject([{ amountBase: 4n }])
    expect(await read(await gateway.buy(id))).toMatchObject({ code: 'session_closed' })
  })

  it('retries a failed close and closes only once', async () => {
    const gateway = await start()
    const id = await gateway.register()
    gateway.chain.failNextClose = true
    expect(await read(await gateway.post(`/sessions/${id}/close`))).toMatchObject({ code: 'close_pending' })
    expect((await gateway.say(id)).status).toBe(409)
    await gateway.sessions.settleStartedCloses()
    await gateway.post(`/sessions/${id}/close`)
    expect(gateway.chain.closes).toHaveLength(1)
  })

  it('answers bad input with typed errors', async () => {
    const gateway = await start()
    expect(await read(await gateway.post('/sessions', { channelId: 'x' }))).toMatchObject({ code: 'invalid_request' })
    expect(await read(await gateway.say('nope'))).toMatchObject({ status: 404, code: 'no_session' })
    expect(await read(await gateway.post('/nope'))).toMatchObject({ code: 'not_found' })
  })
})

describe('the opening charge', () => {
  const env = { OPENING_FEE_BASE: '25' }

  it('is in the first payment and never again', async () => {
    const gateway = await start({ env })
    const id = await gateway.register()
    await gateway.say(id)
    expect(await read(await gateway.buy(id))).toMatchObject({ seq: 1, units: 4, paidBase: '29' })
    expect(await read(await gateway.buy(id))).toMatchObject({ seq: 2, units: 2, paidBase: '31' })
    await gateway.say(id)
    expect(await read(await gateway.buy(id))).toMatchObject({ seq: 3, paidBase: '35' })
    const closed = await gateway.post(`/sessions/${id}/close`)
    const { statement } = (await closed.json()) as { statement: unknown }
    const report = await verifyStatement(parseStatement(JSON.stringify(statement)), async () => gateway.chain.closeRecord())
    expect(report.ok).toBe(true)
  })

  it('is not taken when nothing was bought', async () => {
    const gateway = await start({ env })
    await gateway.post(`/sessions/${await gateway.register()}/close`)
    expect(gateway.chain.closes).toMatchObject([{ amountBase: 0n }])
  })

  it('does not apply to sessions opened before it existed', async () => {
    const other = await start()
    const { session } = other.store.getSession(await other.register())!
    delete session.priceList.openingFeeBase
    const gateway = await start({ env })
    gateway.store.addSession(session, t.registration.zeroSignatureHex)
    await gateway.say(session.id)
    expect(await read(await gateway.buy(session.id))).toMatchObject({ seq: 1, paidBase: '4' })
  })
})

describe('abandoned sessions', () => {
  const HOUR = 3_600_000
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }))
  afterEach(() => void vi.useRealTimers())
  const wait = (ms: number) => vi.setSystemTime(Date.now() + ms)
  /** Buys one whole answer, 6 base units. */
  const buyAnswer = async (gateway: Gateway, id: string) => {
    await gateway.say(id)
    for (let done = false; !done; ) {
      done = ((await (await gateway.buy(id)).json()) as { done: boolean }).done
    }
  }

  it('closes at the highest voucher, and the buyer can still get the bill', async () => {
    const gateway = await start()
    const id = await gateway.register()
    await buyAnswer(gateway, id)
    wait(HOUR)
    await gateway.sessions.closeIdleSessions()
    expect(gateway.chain.closes).toMatchObject([{ amountBase: 6n }])
    expect(await read(await gateway.say(id))).toMatchObject({ code: 'session_closed' })

    const closed = await gateway.post(`/sessions/${id}/close`)
    const { statement } = (await closed.json()) as { statement: unknown }
    const report = await verifyStatement(parseStatement(JSON.stringify(statement)), async () => gateway.chain.closeRecord())
    expect(report.ok).toBe(true)
    expect(gateway.chain.closes).toHaveLength(1)
  })

  it('refunds a session that was never used', async () => {
    const gateway = await start()
    await gateway.register()
    wait(HOUR)
    await gateway.sessions.closeIdleSessions()
    expect(gateway.chain.closes).toMatchObject([{ amountBase: 0n }])
  })

  it('counts from the last payment, not from registration', async () => {
    const gateway = await start()
    const id = await gateway.register()
    wait(HOUR - 1000)
    await buyAnswer(gateway, id)
    wait(HOUR - 1000)
    await gateway.sessions.closeIdleSessions()
    expect(gateway.chain.closes).toHaveLength(0)
    wait(1000)
    await gateway.sessions.closeIdleSessions()
    expect(gateway.chain.closes).toHaveLength(1)
  })

  it('does not cut off a buyer who asks while the check is running', async () => {
    const gateway = await start()
    const id = await gateway.register()
    wait(HOUR)
    const asked = gateway.sessions.chat(id, [{ role: 'user', content: 'hi' }])
    await Promise.all([asked, gateway.sessions.closeIdleSessions()])
    expect(gateway.chain.closes).toHaveLength(0)
    expect(await read(await gateway.buy(id))).toMatchObject({ text: 'abcd' })
  })

  it('retries a failed close and closes only once', async () => {
    const gateway = await start()
    await gateway.register()
    wait(HOUR)
    gateway.chain.failNextClose = true
    await gateway.sessions.closeIdleSessions()
    expect(gateway.chain.closes).toHaveLength(0)
    await gateway.sessions.settleStartedCloses()
    await gateway.sessions.closeIdleSessions()
    expect(gateway.chain.closes).toHaveLength(1)
  })
})

describe('restarts', () => {
  let folder: string
  beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'sachet-gateway-'))))
  afterEach(() => rm(folder, { recursive: true }))

  it('keeps selling from the same total after a restart, then closes in full', async () => {
    const path = join(folder, 'gateway.db')
    const first = await start({ path })
    const id = await first.register()
    await first.say(id)
    await first.buy(id)
    await running.splice(0)[0]?.stop()

    const second = await start({ path, chain: first.chain })
    await second.say(id)
    // The buyer keeps its own total across the gateway's restart.
    const response = await first.payer.fetch(`${second.url}/sessions/${id}/chunk`, { method: 'POST' })
    expect(await read(response)).toMatchObject({ seq: 2, paidBase: '8' })
    await second.post(`/sessions/${id}/close`)
    expect(first.chain.closes).toMatchObject([{ amountBase: 8n }])
  })

  it('does not take the opening charge again after a restart', async () => {
    const path = join(folder, 'gateway.db')
    const env = { OPENING_FEE_BASE: '25' }
    const first = await start({ path, env })
    const id = await first.register()
    await first.say(id)
    await first.buy(id)
    await running.splice(0)[0]?.stop()

    const second = await start({ path, env, chain: first.chain })
    await second.say(id)
    const response = await first.payer.fetch(`${second.url}/sessions/${id}/chunk`, { method: 'POST' })
    expect(await read(response)).toMatchObject({ seq: 2, paidBase: '33' })
  })

  it('still closes an abandoned session after a restart', async () => {
    const path = join(folder, 'gateway.db')
    const first = await start({ path })
    const id = await first.register()
    await first.say(id)
    await first.buy(id)
    await running.splice(0)[0]?.stop()

    const second = await start({ path, chain: first.chain, env: { IDLE_CLOSE_MS: '1' } })
    await new Promise((resolve) => setTimeout(resolve, 5))
    await second.sessions.closeIdleSessions()
    expect(first.chain.closes).toMatchObject([{ amountBase: 4n }])
  })

  it('recovers a voucher when a crash hits between accepting and recording it', async () => {
    const path = join(folder, 'gateway.db')
    const first = await start({ path })
    const id = await first.register()
    await first.say(id)
    vi.spyOn(first.store, 'saveVoucher').mockImplementationOnce(() => {
      throw new Error('power cut')
    })
    expect((await first.buy(id)).status).toBe(500)
    await running.splice(0)[0]?.stop()

    const second = await start({ path, chain: first.chain })
    await second.say(id)
    const response = await first.payer.fetch(`${second.url}/sessions/${id}/chunk`, { method: 'POST' })
    expect(await read(response)).toMatchObject({ seq: 2, paidBase: '8' })
    expect(second.store.vouchers(id).map(({ cumulativeBase }) => cumulativeBase)).toEqual([4n, 8n])
  })
})

describe('the seller’s signature', () => {
  const isSigned = (chunk: Record<string, unknown>, priceBase: bigint) =>
    isPieceSignatureValid(t.TERMS.recipient, t.channelId, UNIT_DEFINITION, {
      seq: Number(chunk['seq']),
      units: Number(chunk['units']),
      textSha256: fingerprint(String(chunk['text'])),
      priceBase,
      cumulativeBase: BigInt(String(chunk['paidBase'])),
    }, String(chunk['sellerSignatureHex']))

  it('comes with every piece, from the account that gets paid', async () => {
    const gateway = await start()
    const id = await gateway.register()
    await gateway.say(id)
    const first: Record<string, unknown> = await read(await gateway.buy(id))
    expect(isSigned(first, 4n)).toBe(true)
    // The same piece sent again carries the same signature.
    expect(await (await fetch(`${gateway.url}/sessions/${id}/last-chunk`)).json()).toMatchObject({ sellerSignatureHex: first['sellerSignatureHex'] })
    expect(isSigned(await read(await gateway.buy(id)), 2n)).toBe(true)
  })

  it('is announced before anyone deposits', async () => {
    const gateway = await start()
    expect(await (await fetch(`${gateway.url}/config`)).json()).toMatchObject({ pieceSignature: PIECE_SIGNATURE, recipient: t.TERMS.recipient })
  })

  it('is not made again each time someone reads the bill', async () => {
    const onSign = vi.fn()
    const gateway = await start({ onSign })
    const id = await gateway.register()
    await gateway.say(id)
    await gateway.buy(id)
    await gateway.buy(id)
    await gateway.post(`/sessions/${id}/close`)
    // Two pieces, signed once when sold and once for the bill.
    expect(onSign).toHaveBeenCalledTimes(4)
    const bills = await Promise.all([1, 2, 3].map(async () => (await fetch(`${gateway.url}/sessions/${id}/statement`)).text()))
    expect(new Set(bills).size).toBe(1)
    expect(onSign).toHaveBeenCalledTimes(4)
  })

  it('is on every line of the bill, also after a restart', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'sachet-signed-'))
    const path = join(folder, 'gateway.db')
    const before = await start({ path })
    const id = await before.register()
    await before.say(id)
    const sold: unknown[] = [(await read(await before.buy(id)) as Record<string, unknown>)['sellerSignatureHex']]
    sold.push((await read(await before.buy(id)) as Record<string, unknown>)['sellerSignatureHex'])
    await before.stop()
    running.splice(running.indexOf(before), 1)

    const after = await start({ path, chain: before.chain })
    await after.post(`/sessions/${id}/close`)
    const statement = parseStatement(await (await fetch(`${after.url}/sessions/${id}/statement`)).text())
    expect(statement.chunks.map(({ sellerSignatureHex }) => sellerSignatureHex)).toEqual(sold)
    const { ok, checks } = await verifyStatement(statement, async () => after.chain.closeRecord())
    expect(ok).toBe(true)
    expect(checks.map(({ name }) => name)).toContain('Seller signatures are valid')
    await after.stop()
    running.splice(running.indexOf(after), 1)
    await rm(folder, { recursive: true })
  })
})
