import { describe, expect, it } from 'vitest'
import { findLocalModel } from './local-model.js'

/** A pretend Ollama with these models. */
function ollama(models: { name: string; size: number; remote_host?: string; capabilities?: string[] }[]) {
  return (async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/tags')) return Response.json({ models })
    const { model } = JSON.parse(String(init?.body)) as { model: string }
    return Response.json({ capabilities: models.find(({ name }) => name === model)?.capabilities })
  }) as typeof fetch
}

describe('findLocalModel', () => {
  it('picks the smallest model that can chat', async () => {
    const found = await findLocalModel(
      ollama([
        { name: 'big', size: 900, capabilities: ['completion'] },
        { name: 'small', size: 400, capabilities: ['completion', 'tools'] },
        { name: 'search-only', size: 100, capabilities: ['embedding'] },
        { name: 'thinker', size: 200, capabilities: ['completion', 'thinking'] },
      ]),
    )
    expect(found).toEqual({ baseUrl: 'http://127.0.0.1:11434/v1', name: 'small' })
  })

  it('never picks a model that runs somewhere else', async () => {
    const remote = { name: 'cloud', size: 1, remote_host: 'https://ollama.com', capabilities: ['completion'] }
    expect(await findLocalModel(ollama([remote]))).toBeNull()
  })

  it('finds nothing when Ollama is not running, is empty or answers oddly', async () => {
    const refused = (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch
    const odd = (async () => Response.json({ hello: 'there' })) as typeof fetch
    expect(await findLocalModel(refused)).toBeNull()
    expect(await findLocalModel(ollama([]))).toBeNull()
    expect(await findLocalModel(odd)).toBeNull()
  })
})
