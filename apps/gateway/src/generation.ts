import type { Message, Upstream } from './upstream.js'

/** One answer being read from the model, a chunk at a time. */
export class Generation {
  readonly #abort = new AbortController()
  readonly #pieces: ReturnType<Upstream>
  readonly #timeoutMs: number
  /** What the whole answer used, once the model has finished and said so. */
  usedUnits: number | undefined

  constructor(upstream: Upstream, messages: Message[], timeoutMs: number) {
    this.#pieces = upstream(messages, this.#abort.signal)
    this.#timeoutMs = timeoutMs
  }

  /** Reads up to `count` pieces. Returns fewer at the end of the answer. */
  async read(count: number): Promise<string[]> {
    const timer = setTimeout(() => this.stop(), this.#timeoutMs)
    const pieces: string[] = []
    try {
      while (pieces.length < count) {
        const next = await this.#pieces.next()
        if (next.done) {
          this.usedUnits ??= next.value
          break
        }
        pieces.push(next.value)
      }
      return pieces
    } finally {
      clearTimeout(timer)
    }
  }

  /** Ends the request to the model. */
  stop(): void {
    this.#abort.abort()
  }
}
