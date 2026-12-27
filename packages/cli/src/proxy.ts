import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { GatewayError, type Buyer, type GatewayInfo, type Message } from './client.js'

const MAX_BODY_BYTES = 256 * 1024
/** Apps count tokens and buyers pay by the character. Four is a rough figure for English. */
const CHARACTERS_PER_TOKEN = 4

const textPart = z.object({ type: z.literal('text'), text: z.string() })
const requestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'developer', 'user', 'assistant']),
        content: z.union([z.string(), z.array(textPart).transform((parts) => parts.map(({ text }) => text).join(''))]),
      }),
    )
    .min(1),
  stream: z.boolean().nullish(),
  max_tokens: z.number().int().positive().nullish(),
  max_completion_tokens: z.number().int().positive().nullish(),
})

/** A problem to report in the shape AI apps expect. */
class RequestProblem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

/** What the proxy needs. */
export interface ProxyOptions {
  buyer: Pick<Buyer, 'ask'>
  info: Pick<GatewayInfo, 'model' | 'maxPromptChars'>
  /** Apps must send this. Without it, any web page open on this computer could spend the deposit. */
  apiKey: string
}

/**
 * Lets an app that speaks the OpenAI chat format buy answers from an open session.
 * It answers one request at a time, because a session sells one answer at a time.
 */
export function createProxy(options: ProxyOptions): Server {
  let last: Promise<unknown> = Promise.resolve()
  return createServer((request, response) => {
    void handle(options, request, response, (work) => {
      const mine = last.then(work)
      last = mine.catch(() => undefined)
      return mine
    }).catch((error: unknown) => sendProblem(response, error))
  })
}

async function handle(
  { buyer, info, apiKey }: ProxyOptions,
  request: IncomingMessage,
  response: ServerResponse,
  inTurn: (work: () => Promise<void>) => Promise<void>,
): Promise<void> {
  if (!isSame(request.headers.authorization ?? '', `Bearer ${apiKey}`)) {
    throw new RequestProblem(401, 'invalid_api_key', 'Use the API key that Sachet printed when it started.')
  }
  const route = `${request.method} ${request.url?.split('?')[0]}`
  if (route === 'GET /v1/models') {
    return sendJson(response, 200, { object: 'list', data: [{ id: info.model, object: 'model', created: 0, owned_by: 'sachet' }] })
  }
  if (route !== 'POST /v1/chat/completions') throw new RequestProblem(404, 'not_found', 'Sachet only offers chat completions.')

  const { messages, stream, maxCharacters } = await readRequest(request, info.maxPromptChars)
  await inTurn(async () => {
    // The app may have given up while waiting for its turn.
    if (response.destroyed) return
    const id = `chatcmpl-${randomUUID()}`
    const created = Math.floor(Date.now() / 1000)
    const about = { id, created, model: info.model }
    const event = (delta: object, finish_reason: string | null) =>
      response.write(`data: ${JSON.stringify({ ...about, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })}\n\n`)

    let text = ''
    let characters = 0
    let finish = 'stop'
    for await (const chunk of buyer.ask(messages)) {
      text += chunk.text
      characters += chunk.units
      if (stream) {
        if (!response.headersSent) {
          response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
          event({ role: 'assistant', content: '' }, null)
        }
        event({ content: chunk.text }, null)
      }
      // Leaving the loop stops paying.
      if (response.destroyed) return
      if (characters >= maxCharacters) {
        finish = 'length'
        break
      }
    }
    if (stream) {
      if (!response.headersSent) response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      event({}, finish)
      response.end('data: [DONE]\n\n')
      return
    }
    const tokens = Math.ceil(characters / CHARACTERS_PER_TOKEN)
    sendJson(response, 200, {
      ...about,
      object: 'chat.completion',
      choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: finish }],
      // An estimate, because apps expect tokens and buyers pay by the character. Questions are free, so they count as zero.
      usage: { prompt_tokens: 0, completion_tokens: tokens, total_tokens: tokens },
    })
  })
}

async function readRequest(request: IncomingMessage, maxChars: number) {
  let body = ''
  request.setEncoding('utf8')
  for await (const part of request) {
    body += part as string
    if (body.length > MAX_BODY_BYTES) throw new RequestProblem(413, 'too_large', 'The request is too large.')
  }
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    throw new RequestProblem(400, 'invalid_request', 'The request is not valid JSON.')
  }
  const parsed = requestSchema.safeParse(json)
  if (!parsed.success) throw new RequestProblem(400, 'invalid_request', 'Sachet accepts text messages only, without tools or images.')
  const { stream, max_tokens, max_completion_tokens } = parsed.data
  // An empty message carries nothing, and the gateway refuses it.
  const messages = parsed.data.messages
    .filter(({ content }) => content !== '')
    .map(({ role, content }): Message => ({ role: role === 'developer' ? 'system' : role, content }))
  if (messages.length === 0) throw new RequestProblem(400, 'invalid_request', 'The messages are empty.')
  if (messages.reduce((sum, { content }) => sum + content.length, 0) > maxChars) {
    throw new RequestProblem(400, 'context_length_exceeded', `The limit is ${maxChars} characters. Start a new conversation in your app.`)
  }
  return { messages, stream: stream === true, maxCharacters: (max_completion_tokens ?? max_tokens ?? Infinity) * CHARACTERS_PER_TOKEN }
}

/** Compares without leaking, through timing, how much of the key was right. */
function isSame(given: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(given), digest(expected))
}

function sendJson(response: ServerResponse, status: number, body: object): void {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

function sendProblem(response: ServerResponse, error: unknown): void {
  if (response.destroyed) return
  const known = error instanceof RequestProblem || error instanceof GatewayError
  const message = known ? error.message : 'Something went wrong. Try again.'
  const code = known ? error.code : 'internal'
  const body = { error: { message, type: 'sachet_error', code } }
  if (response.headersSent) return void response.end(`data: ${JSON.stringify(body)}\n\n`)
  // 402 tells an app that this is about money, and stops it from retrying at once.
  const status = error instanceof RequestProblem ? error.status : code === 'spend_limit' ? 402 : 502
  sendJson(response, status, body)
}
