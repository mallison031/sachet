import { z } from 'zod'

const OLLAMA_URL = 'http://127.0.0.1:11434'
const TIMEOUT_MS = 2000

const tagsSchema = z.object({
  models: z.array(
    z.object({
      name: z.string(),
      size: z.number(),
      remote_model: z.string().optional(),
      remote_host: z.string().optional(),
    }),
  ),
})
const showSchema = z.object({ capabilities: z.array(z.string()).optional() })

/** Settings that point the gateway at a model on this computer. */
export interface LocalModel {
  baseUrl: string
  name: string
}

/**
 * Finds the smallest chat model in a running Ollama, or null. The smallest answers fastest.
 * Skips models that run in Ollama's cloud, so questions stay on this computer, and models
 * that think first, because their hidden thinking would use up the answer's limit.
 */
export async function findLocalModel(request: typeof fetch = fetch): Promise<LocalModel | null> {
  const ask = async (path: string, init: RequestInit = {}): Promise<unknown> => {
    const response = await request(`${OLLAMA_URL}${path}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!response.ok) throw new Error(`Ollama answered with status ${response.status}`)
    return response.json()
  }
  try {
    const { models } = tagsSchema.parse(await ask('/api/tags'))
    const local = models.filter((model) => !model.remote_model && !model.remote_host)
    for (const { name } of local.sort((a, b) => a.size - b.size)) {
      const shown = await ask('/api/show', { method: 'POST', body: JSON.stringify({ model: name }) })
      const { capabilities = [] } = showSchema.parse(shown)
      if (capabilities.includes('completion') && !capabilities.includes('thinking')) {
        return { baseUrl: `${OLLAMA_URL}/v1`, name }
      }
    }
  } catch {
    // Not running, or not Ollama. The stand-in model is used instead.
  }
  return null
}
