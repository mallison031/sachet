import { createInterface } from 'node:readline'

/** One key press can arrive twice when a parent process passes it on. */
const REPEAT_MS = 1000

/**
 * Runs `onStop` once when the person or the system asks the program to end, instead
 * of ending it at once. Only a second Ctrl+C, a second or more later, ends it immediately.
 * Returns the Ctrl+C handler, for prompts that catch the key themselves.
 */
export function stopGently(onStop: () => void): () => void {
  let first: number | null = null
  const stop = () => {
    if (first !== null) return
    first = Date.now()
    onStop()
  }
  const interrupt = () => {
    if (first !== null && Date.now() - first > REPEAT_MS) process.exit(130)
    stop()
  }
  process.on('SIGINT', interrupt)
  process.on('SIGTERM', stop)
  process.on('SIGHUP', stop)
  return interrupt
}

/** Reads questions from the terminal or piped input until it ends or `signal` stops it. */
export function openPrompt(signal: AbortSignal, onInterrupt: () => void) {
  // Closing a prompt resets the terminal, which fails when the window is already gone.
  process.stdin.on('error', () => undefined)
  const input = createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' })
  const stopped = new Promise<null>((resolve) => {
    signal.addEventListener('abort', () => {
      input.close()
      resolve(null)
    })
  })
  let ended = false
  input.on('close', () => (ended = true))
  input.on('SIGINT', onInterrupt)
  const lines = input[Symbol.asyncIterator]()
  const next = async () => {
    try {
      const { value, done } = (await lines.next()) as IteratorResult<string, undefined>
      return done ? null : value
    } catch {
      // The terminal is gone, so there are no more questions. The session must still be closed.
      return null
    }
  }
  return {
    close: () => input.close(),
    question: async (): Promise<string | null> => {
      if (signal.aborted) return null
      // Piped input can end while answers are still arriving.
      if (!ended) input.prompt()
      return Promise.race([next(), stopped])
    },
  }
}
