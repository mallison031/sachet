import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, expect, it } from 'vitest'
import { loadConfig } from './config.js'
import { openAiUpstream } from './upstream.js'

let stop = () => {}
afterEach(() => stop())

async function read(parts: string[], maxUnits = 10, status = 200) {
  const server = createServer(async (_request, response) => {
    response.writeHead(status, { 'content-type': 'text/event-stream' })
    for (const part of parts) {
      response.write(part)
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    response.end()
  }).listen(0, '127.0.0.1')
  stop = () => void server.close()
  await new Promise((resolve) => server.once('listening', resolve))
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
  const upstream = openAiUpstream({ baseUrl, model: 'fake', maxUnits })
  const pieces: string[] = []
  const answer = upstream([{ role: 'user', content: 'hi' }], new AbortController().signal)
  for await (const text of answer) pieces.push(text)
  return pieces
}
const piece = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`

it('joins split events and skips empty ones', async () => {
  const whole = piece('one') + piece('') + 'data: {"choices":[]}\n\n' + piece('é') + 'data: [DONE]\n\n'
  expect(await read([whole.slice(0, 25), whole.slice(25)])).toEqual(['one', 'é'])
})

it('stops at the unit cap even when the model does not', async () => {
  expect(await read([piece('a'), piece('b'), piece('c')], 2)).toEqual(['a', 'b'])
})

it('fails when the model refuses', async () => {
  await expect(read([], 10, 500)).rejects.toThrow('status 500')
})

it('requires a cap for a hosted model', () => {
  const env = {
    GATEWAY_SIGNER_SECRET: Keypair.random().secret(),
    MPP_SECRET_KEY: 'x'.repeat(32),
    UPSTREAM_MODEL: 'm',
    UPSTREAM_BASE_URL: 'https://models.example/v1',
  }
  expect(() => loadConfig(env)).toThrow(/HOSTED_UNIT_CAP/)
  expect(loadConfig({ ...env, HOSTED_UNIT_CAP: '1000' }).HOSTED_UNIT_CAP).toBe(1000)
})

it('names a bad secret without printing it', () => {
  const env = { MPP_SECRET_KEY: 'x'.repeat(32), UPSTREAM_MODEL: 'm', GATEWAY_SIGNER_SECRET: 'SBADSECRET' }
  expect(() => loadConfig(env)).toThrow(/GATEWAY_SIGNER_SECRET/)
  expect(() => loadConfig(env)).not.toThrow(/SBADSECRET/)
})
