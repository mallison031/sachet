import { countCharacters } from '@sachet/core'
import type { Message, Upstream } from './upstream.js'

/** One answer being read from the model, a chunk at a time. */
export class Generation {
  readonly #abort = new AbortController()
  readonly #pieces: ReturnType<Upstream>
  readonly #timeoutMs: number
  /** Text the model sent that has not been read yet. */
  #rest = ''
  /** What the whole answer used, once the model has finished and said so. */
  usedUnits: number | undefined

  constructor(upstream: Upstream, messages: Message[], timeoutMs: number) {
    this.#pieces = upstream(messages, this.#abort.signal)
    this.#timeoutMs = timeoutMs
  }

  /** Reads up to `count` characters. Returns fewer only at the end of the answer. */
  async read(count: number): Promise<string> {
    const timer = setTimeout(() => this.stop(), this.#timeoutMs)
    try {
      // A model can send half an emoji, so wait for the other half.
      while (countCharacters(this.#rest) < count || /[\uD800-\uDBFF]$/.test(this.#rest)) {
        const next = await this.#pieces.next()
        if (next.done) {
          this.usedUnits ??= next.value
          break
        }
        this.#rest += next.value
      }
      const characters = [...this.#rest]
      this.#rest = characters.slice(count).join('')
      return characters.slice(0, count).join('')
    } finally {
      clearTimeout(timer)
    }
  }

  /** Ends the request to the model. */
  stop(): void {
    this.#abort.abort()
  }
}
