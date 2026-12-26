import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, expect, it } from 'vitest'
import { loadConfig, modelHost } from './config.js'
import { ModelBusyError, openAiUpstream } from './upstream.js'

let stop = () => {}
afterEach(() => stop())

let sent: unknown
async function read(parts: string[], maxUnits = 10, status = 200, reasoningEffort?: string) {
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const part of request) body += String(part)
    sent = JSON.parse(body)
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
  const upstream = openAiUpstream({ baseUrl, model: 'fake', maxUnits, reasoningEffort })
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

it('says when the model is turning requests away', async () => {
  await expect(read([], 10, 429)).rejects.toBeInstanceOf(ModelBusyError)
})

/** A model that sends each reply in turn, then keeps sending the last one. */
async function replies(...list: { status: number; headers?: Record<string, string>; body?: string }[]) {
  let calls = 0
  const server = createServer((request, response) => {
    request.resume()
    const reply = list[Math.min(calls++, list.length - 1)]!
    response.writeHead(reply.status, reply.headers).end(reply.body)
  }).listen(0, '127.0.0.1')
  stop = () => void server.close()
  await new Promise((resolve) => server.once('listening', resolve))
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
  const upstream = openAiUpstream({ baseUrl, model: 'fake', maxUnits: 10, reportUsage: true })
  return { ask: (signal = new AbortController().signal) => upstream([{ role: 'user', content: 'hi' }], signal), calls: () => calls }
}
const usage = 'data: {"choices":[],"usage":{"total_tokens":42}}\n\ndata: [DONE]\n\n'

it('waits out a short limit, then answers and reports what the model used', async () => {
  const model = await replies({ status: 429, headers: { 'retry-after': '1' } }, { status: 200, body: piece('a') + usage })
  const answer = model.ask()
  expect(await answer.next()).toEqual({ done: false, value: 'a' })
  expect(await answer.next()).toEqual({ done: true, value: 42 })
  expect(model.calls()).toBe(2)
})

it.each([
  [{ 'retry-after': '700' }, 700],
  [{ 'retry-after': 'soon' }, null],
  [{}, null],
])('does not wait for a long or unknown limit %j', async (headers, seconds) => {
  const model = await replies({ status: 429, headers })
  await expect(model.ask().next()).rejects.toMatchObject({ retryAfterSeconds: seconds })
  expect(model.calls()).toBe(1)
})

it('stops waiting when the answer is stopped', async () => {
  const model = await replies({ status: 429, headers: { 'retry-after': '10' } })
  const abort = new AbortController()
  setTimeout(() => abort.abort(), 100)
  await expect(model.ask(abort.signal).next()).rejects.toThrow()
  expect(model.calls()).toBe(1)
})

it('asks for the usage only when it is needed', async () => {
  await read([piece('a')])
  expect(sent).not.toHaveProperty('stream_options')
})

it('asks for a reasoning effort only when one is set', async () => {
  await read([piece('a')])
  expect(sent).not.toHaveProperty('reasoning_effort')
  await read([piece('a')], 10, 200, 'low')
  expect(sent).toMatchObject({ reasoning_effort: 'low', max_tokens: 10 })
})

it('names who else reads the questions, and nobody for a model on this machine', () => {
  expect(modelHost('https://models.example/v1')).toBe('models.example')
  expect(modelHost('http://localhost:11434/v1')).toBeNull()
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
