import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as t from './testing.js'

let gateway: Awaited<ReturnType<typeof t.startGateway>>
beforeEach(() => t.stubCommitmentKeyRead())
afterEach(async () => {
  await gateway.stop()
  vi.restoreAllMocks()
})

it('serves the web app beside the API when told where it is', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'sachet-web-'))
  await writeFile(join(folder, 'index.html'), '<title>Sachet</title>')
  try {
    gateway = await t.startGateway({ env: { WEB_DIR: folder } })
    expect(await (await fetch(gateway.root)).text()).toContain('Sachet')
    expect((await fetch(`${gateway.url}/config`)).headers.get('content-type')).toContain('json')
    expect((await fetch(`${gateway.root}/missing`)).status).toBe(404)
  } finally {
    await rm(folder, { recursive: true })
  }
})

it('compresses scripts, lets browsers keep them, and keeps the page itself fresh', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'sachet-web-'))
  const script = 'console.log("Sachet")\n'.repeat(500)
  await mkdir(join(folder, 'assets'))
  await writeFile(join(folder, 'index.html'), '<title>Sachet</title>')
  await writeFile(join(folder, 'assets', 'index-abc.js'), script)
  await writeFile(join(folder, 'assets', 'font-abc.woff2'), 'font')
  const get = (path: string, encoding: string) =>
    fetch(`${gateway.root}/${path}`, { headers: { 'accept-encoding': encoding } })
  try {
    gateway = await t.startGateway({ env: { WEB_DIR: folder } })
    const small = await get('assets/index-abc.js', 'gzip')
    expect(small.headers.get('content-encoding')).toBe('gzip')
    expect(small.headers.get('content-type')).toContain('javascript')
    expect(Number(small.headers.get('content-length'))).toBeLessThan(script.length / 10)
    expect(await small.text()).toBe(script)

    const plain = await get('assets/index-abc.js', 'identity')
    expect(plain.headers.get('content-encoding')).toBeNull()
    expect(await plain.text()).toBe(script)
    for (const response of [small, plain]) {
      expect(response.headers.get('vary')).toContain('Accept-Encoding')
      expect(response.headers.get('cache-control')).toContain('immutable')
    }
    expect((await get('assets/font-abc.woff2', 'gzip')).headers.get('cache-control')).toContain('immutable')
    expect((await get('', 'gzip')).headers.get('cache-control')).not.toContain('immutable')
    expect((await get('assets/missing.js', 'gzip')).status).toBe(404)
  } finally {
    await rm(folder, { recursive: true })
  }
})

it('serves no files by default', async () => {
  gateway = await t.startGateway()
  expect((await fetch(gateway.root)).status).toBe(404)
})

it('refuses new sessions when too many are open, but still answers a buyer who has one', async () => {
  gateway = await t.startGateway({ env: { MAX_OPEN_SESSIONS: '1' } })
  const id = await gateway.register()
  expect(await gateway.register()).toBe(id)
  vi.spyOn(gateway.store, 'getSessionByChannel').mockReturnValue(null)
  const refused = await gateway.post('/sessions', t.registration)
  expect(refused.status).toBe(503)
  expect(await refused.json()).toMatchObject({ code: 'too_many_sessions' })
})

it('limits each visitor separately, only when it knows a proxy is in front', async () => {
  const left = async (visitor: string) => {
    const response = await fetch(`${gateway.url}/sessions`, { method: 'POST', headers: { 'x-forwarded-for': visitor } })
    return response.headers.get('ratelimit-remaining')
  }
  gateway = await t.startGateway({ env: { TRUSTED_PROXIES: '1' } })
  expect([await left('203.0.113.1'), await left('203.0.113.1'), await left('203.0.113.2')]).toEqual(['59', '58', '59'])
  // The last address is the one the proxy added. Anything before it came from the visitor.
  expect(await left('198.51.100.9, 203.0.113.1')).toBe('57')
})

it('gives each visitor a daily share of questions, and does not count refused ones', async () => {
  gateway = await t.startGateway({ env: { TRUSTED_PROXIES: '1', QUESTIONS_PER_VISITOR_PER_DAY: '2' } })
  const id = await gateway.register()
  const ask = async (visitor: string, content: string) => {
    const response = await fetch(`${gateway.url}/sessions/${id}/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': visitor },
      body: JSON.stringify({ messages: [{ role: 'user', content }] }),
    })
    return [response.status, ((await response.json()) as { code?: string }).code]
  }
  expect(await ask('203.0.113.1', 'x'.repeat(9000))).toEqual([413, 'prompt_too_long'])
  expect(await ask('203.0.113.1', 'one')).toEqual([202, undefined])
  expect(await ask('203.0.113.1', 'two')).toEqual([202, undefined])
  expect(await ask('203.0.113.1', 'three')).toEqual([429, 'visitor_share_used'])
  expect(await ask('203.0.113.2', 'one')).toEqual([202, undefined])
})
