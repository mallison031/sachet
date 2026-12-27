import { CHANNEL_WASM_HASH, PIECE_SIGNATURE, serializeStatement, UNIT_DEFINITION } from '@sachet/core'
import { StrKey } from '@stellar/stellar-sdk'
import express, { type ErrorRequestHandler, type Express, type Request as HttpRequest, type RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { modelHost } from './config.js'
import { ApiError } from './errors.js'
import { giveTestMoney } from './free-money.js'
import { SessionService, type Dependencies } from './sessions.js'
import { webFiles } from './web-files.js'

const hex = (bytes: number) => z.string().regex(new RegExp(`^[0-9a-f]{${bytes * 2}}$`))
const registration = z.strictObject({
  channelId: z.string().refine((value) => StrKey.isValidContract(value)),
  openedTx: hex(32),
  zeroSignatureHex: hex(64),
  termsSignatureHex: hex(64),
})
const testWallet = z.strictObject({ address: z.string().refine((value) => StrKey.isValidEd25519PublicKey(value)) })
const chat = z.strictObject({
  messages: z
    .array(
      z.strictObject({ role: z.enum(['system', 'user', 'assistant']), content: z.string().min(1) }),
    )
    .min(1)
    .max(200),
})

/** Builds the HTTP API around a session service. */
export function createApp(deps: Dependencies, sessions: SessionService): Express {
  const { config, recipient, log } = deps
  const app = express()
  app.disable('x-powered-by')
  // Behind a tunnel, every visitor would otherwise share one rate limit.
  app.set('trust proxy', config.TRUSTED_PROXIES)
  app.use(express.json({ limit: '256kb' }))
  // Chunk requests are not limited here. Each one costs money or repeats a priced offer.
  const limitStarts = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { code: 'too_many_requests', message: 'Wait a minute and try again.' },
  })
  const share = config.QUESTIONS_PER_VISITOR_PER_DAY
  const limitShare: RequestHandler = share
    ? rateLimit({
        windowMs: 24 * 60 * 60_000,
        limit: share,
        // The headers already describe the limit per minute.
        standardHeaders: false,
        legacyHeaders: false,
        skipFailedRequests: true,
        message: { code: 'visitor_share_used', message: 'You have asked as many questions as one visitor can today. Close the session to get your change.' },
      })
    : (_request, _response, next) => next()

  app.get('/healthz', (_request, response) => void response.json({ ok: true }))

  app.get('/v1/config', (_request, response) => {
    response.json({
      network: config.STELLAR_NETWORK,
      recipient,
      asset: config.CHANNEL_ASSET,
      contractWasmHash: CHANNEL_WASM_HASH,
      minRefundWaitLedgers: config.MIN_REFUND_WAIT_LEDGERS,
      maxDepositBase: `${config.MAX_DEPOSIT_BASE}`,
      maxSessionSpendBase: `${config.MAX_SESSION_SPEND_BASE}`,
      maxPromptChars: config.MAX_PROMPT_CHARS,
      maxUnitsPerRequest: config.MAX_UNITS_PER_REQUEST,
      chunkUnits: config.CHUNK_UNITS,
      unitDefinition: UNIT_DEFINITION,
      pieceSignature: PIECE_SIGNATURE,
      idleCloseMs: config.IDLE_CLOSE_MS,
      model: config.UPSTREAM_MODEL,
      modelHost: modelHost(config.UPSTREAM_BASE_URL),
      pricePer1kUnitsBase: `${config.PRICE_PER_1K_UNITS_BASE}`,
      openingFeeBase: `${config.OPENING_FEE_BASE}`,
      // Display only. Never used for billing.
      naira:
        config.NGN_PER_TOKEN && config.NGN_RATE_DATE
          ? { perToken: config.NGN_PER_TOKEN, asOf: config.NGN_RATE_DATE }
          : null,
    })
  })

  // Free test money only, for buyers whose network cannot reach Stellar's own service.
  const limitTestMoney = rateLimit({
    windowMs: 60_000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { code: 'too_many_requests', message: 'Wait a minute and try again.' },
  })
  app.post('/v1/test-money', limitTestMoney, async (request, response) => {
    await giveTestMoney(parse(testWallet, request.body).address)
    response.json({ funded: true })
  })

  app.post('/v1/sessions', limitStarts, async (request, response) => {
    const session = await sessions.register(parse(registration, request.body))
    response.status(201).json({
      id: session.id,
      channelId: session.channelId,
      depositBase: `${session.depositBase}`,
      chunkUnits: session.chunkUnits,
      priceList: {
        ...session.priceList,
        pricePer1kUnitsBase: `${session.priceList.pricePer1kUnitsBase}`,
        openingFeeBase: `${session.priceList.openingFeeBase ?? 0n}`,
      },
    })
  })

  app.post('/v1/sessions/:id/chat', limitStarts, limitShare, async (request, response) => {
    await sessions.chat(sessionId(request), parse(chat, request.body).messages)
    response.status(202).json({ started: true })
  })

  app.post('/v1/sessions/:id/chunk', async (request, response) => {
    const { authorization } = request.headers
    const paid = await sessions.chunk(
      sessionId(request),
      new Request('http://sachet/chunk', {
        method: 'POST',
        headers: authorization ? { authorization } : {},
      }),
    )
    response.status(paid.status)
    paid.headers.forEach((value, name) => response.setHeader(name, value))
    response.send(Buffer.from(await paid.arrayBuffer()))
  })

  app.get('/v1/sessions/:id/last-chunk', async (request, response) => {
    const sold = await sessions.resend(sessionId(request))
    response.set('Cache-Control', 'no-store').json(sold)
  })

  app.post('/v1/sessions/:id/close', async (request, response) => {
    const { closedTx, statement } = await sessions.close(sessionId(request))
    response.json({
      closedTx,
      statement: statement && (JSON.parse(serializeStatement(statement)) as unknown),
    })
  })

  app.get('/v1/sessions/:id/statement', (request, response) => {
    response.type('json').send(serializeStatement(sessions.statement(sessionId(request))))
  })

  if (config.WEB_DIR) app.use(webFiles(config.WEB_DIR))

  app.use(() => {
    throw new ApiError(404, 'not_found', 'There is nothing here.')
  })

  const sendError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (response.headersSent) return next(error)
    const known = toApiError(error)
    if (!known) log(`Unexpected error: ${error instanceof Error ? error.message : 'unknown'}`)
    const { status, code, message } =
      known ?? new ApiError(500, 'internal', 'Something went wrong. Try again.')
    response.status(status).json({ code, message })
  }
  app.use(sendError)
  return app
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body)
  if (result.success) return result.data
  const fields = result.error.issues.map(({ path }) => path.join('.') || 'body')
  throw new ApiError(400, 'invalid_request', `Check these fields: ${[...new Set(fields)].join(', ')}`)
}

function sessionId(request: HttpRequest): string {
  return String(request.params['id'])
}

/** Express reports unreadable or oversized JSON with its own status codes. */
function toApiError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error
  const status = (error as { status?: unknown } | null)?.status
  if (status === 413) return new ApiError(413, 'body_too_large', 'The request is too large.')
  if (status === 400) return new ApiError(400, 'invalid_request', 'The request is not valid JSON.')
  return null
}
