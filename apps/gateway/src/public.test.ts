import { mkdtemp, rm, writeFile } from 'node:fs/promises'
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
