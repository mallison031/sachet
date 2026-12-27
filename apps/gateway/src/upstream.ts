import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'

/** One message of the conversation, as sent to the model. */
export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** Streams a model's answer. How the text is cut does not matter, because buyers pay by the character. Ends with the tokens used, if the model says. */
export type Upstream = (messages: Message[], signal: AbortSignal) => AsyncGenerator<string, number | undefined>

/** Settings for {@link openAiUpstream}. */
export interface UpstreamOptions {
  baseUrl: string
  apiKey?: string | undefined
  model: string
  /** Most pieces to read from the model. This limits the model's work, not what buyers pay. */
  maxUnits: number
  reasoningEffort?: string | undefined
  /** Ask the model how many tokens each answer used. */
  reportUsage?: boolean | undefined
}

/** The model's owner is turning requests away for now, for example at a daily limit. */
export class ModelBusyError extends Error {
  /** When the model's owner says to try again, or null when they did not say. */
  constructor(readonly retryAfterSeconds: number | null) {
    super('Model answered with status 429')
  }
}

/** The longest a buyer is kept waiting for a limit to pass, for one refusal and in all. */
const MAX_WAIT_SECONDS = 15
const MAX_TOTAL_WAIT_SECONDS = 30

const event = z.object({
  choices: z.array(z.object({ delta: z.object({ content: z.string().nullish() }).optional() })),
  usage: z.object({ total_tokens: z.number().int().nonnegative() }).nullish(),
})

/** Connects to any OpenAI-compatible chat endpoint. Reads only as fast as the caller asks. */
export function openAiUpstream(options: UpstreamOptions): Upstream {
  const url = `${options.baseUrl.replace(/\/$/, '')}/chat/completions`
  return async function* (messages, signal) {
    const request = {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: options.model,
        messages,
        stream: true,
        max_tokens: options.maxUnits,
        ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
        ...(options.reportUsage ? { stream_options: { include_usage: true } } : {}),
      }),
    }
    let response = await fetch(url, request)
    let waited = 0
    while (response.status === 429) {
      await response.body?.cancel()
      const seconds = retryAfter(response)
      if (seconds === null || seconds > MAX_WAIT_SECONDS || waited + seconds > MAX_TOTAL_WAIT_SECONDS) {
        throw new ModelBusyError(seconds)
      }
      waited += seconds
      await wait(seconds * 1000, undefined, { signal })
      response = await fetch(url, request)
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      throw new Error(`Model answered with status ${response.status}`)
    }
    let units = 0
    let used: number | undefined
    for await (const data of serverSentData(response.body)) {
      if (data === '[DONE]') return used
      const { choices, usage } = event.parse(JSON.parse(data))
      used = usage?.total_tokens ?? used
      const piece = choices[0]?.delta?.content
      if (!piece) continue
      yield piece
      // The model may ignore max_tokens, so stop here too.
      if (++units >= options.maxUnits) return
    }
    return used
  }
}

/** Whole seconds until the next try, at least one. Null when the reply does not say. */
function retryAfter(response: Response): number | null {
  const seconds = Number(response.headers.get('retry-after') ?? Number.NaN)
  return Number.isFinite(seconds) && seconds >= 0 ? Math.max(1, Math.ceil(seconds)) : null
}

/** Yields the value of each `data:` line in a server-sent event stream. */
async function* serverSentData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (line.startsWith('data:')) yield line.slice(5).trim()
    }
  }
}
