import { z } from 'zod'

/** One message of the conversation, as sent to the model. */
export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** Streams a model's answer. Each yielded piece is one billable unit. */
export type Upstream = (messages: Message[], signal: AbortSignal) => AsyncGenerator<string>

/** Settings for {@link openAiUpstream}. */
export interface UpstreamOptions {
  baseUrl: string
  apiKey?: string | undefined
  model: string
  maxUnits: number
  reasoningEffort?: string | undefined
}

/** The model's owner is turning requests away for now, for example at a daily limit. */
export class ModelBusyError extends Error {}

const event = z.object({
  choices: z.array(z.object({ delta: z.object({ content: z.string().nullish() }).optional() })),
})

/** Connects to any OpenAI-compatible chat endpoint. Reads only as fast as the caller asks. */
export function openAiUpstream(options: UpstreamOptions): Upstream {
  const url = `${options.baseUrl.replace(/\/$/, '')}/chat/completions`
  return async function* (messages, signal) {
    const response = await fetch(url, {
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
      }),
    })
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      if (response.status === 429) throw new ModelBusyError('Model answered with status 429')
      throw new Error(`Model answered with status ${response.status}`)
    }
    let units = 0
    for await (const data of serverSentData(response.body)) {
      if (data === '[DONE]') return
      const piece = event.parse(JSON.parse(data)).choices[0]?.delta?.content
      if (!piece) continue
      yield piece
      // The model may ignore max_tokens, so stop here too.
      if (++units >= options.maxUnits) return
    }
  }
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
