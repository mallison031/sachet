import type { AddressInfo } from 'node:net'
import { createBuyer, registerChannel, type Buyer, type PaidChunk } from '@sachet/cli/client'
import { createProxy } from '@sachet/cli/proxy'
import { checkReceived, verifyStatement } from '@sachet/core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as t from './testing.js'

const KEY = 'sachet-test'
const HELLO = [{ role: 'user', content: 'hi' }]

let gateway: Awaited<ReturnType<typeof t.startGateway>>
let stop: () => void
beforeEach(() => t.stubCommitmentKeyRead())
afterEach(async () => {
  stop()
  await gateway.stop()
  vi.restoreAllMocks()
})

/** Starts a gateway, an open session and a proxy that pays from it. */
async function setup(options: t.GatewayOptions = {}) {
  gateway = await t.startGateway(options)
  const session = await registerChannel(gateway.root, t.TERMS, t.buyer, t.channelId, t.registration.openedTx)
  const buyer = createBuyer(gateway.root, session, t.buyer)
  const paid: PaidChunk[] = []
  const recording: Pick<Buyer, 'ask'> = {
    async *ask(messages) {
      for await (const chunk of buyer.ask(messages)) {
        paid.push(chunk)
        yield chunk
      }
    },
  }
  const proxy = createProxy({ buyer: recording, info: { model: 'fake', maxPromptChars: 100 }, apiKey: KEY })
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve))
  stop = () => {
    proxy.closeAllConnections()
    proxy.close()
  }
  const url = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/v1`
  const ask = (body: unknown, key = KEY) =>
    fetch(`${url}/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body) })
  return { buyer, paid, url, ask }
}

it('answers in the OpenAI format and pays for it, with a bill that verifies', async () => {
  const { ask, buyer, paid } = await setup()
  const answer = await (await ask({ model: 'any', messages: [{ role: 'system', content: 'Be kind' }, ...HELLO] })).json()
  expect(answer).toMatchObject({
    object: 'chat.completion',
    choices: [{ message: { role: 'assistant', content: 'abcdef' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 0, completion_tokens: 6 },
  })
  const { statement } = await buyer.close()
  expect((await verifyStatement(statement!, async () => gateway.chain.closeRecord())).ok).toBe(true)
  expect(checkReceived(statement!, paid).problems).toEqual([])
})

it('streams, and accepts text in parts', async () => {
  const { ask } = await setup()
  const response = await ask({ stream: true, messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] })
  expect(response.headers.get('content-type')).toBe('text/event-stream')
  const events = (await response.text()).trim().split('\n\n').map((line) => line.slice(6))
  expect(events.pop()).toBe('[DONE]')
  const choices = events.map((event) => (JSON.parse(event) as { choices: { delta: { content?: string }; finish_reason: string | null }[] }).choices[0])
  expect(choices.map((choice) => choice?.delta.content ?? '').join('')).toBe('abcdef')
  expect(choices.at(-1)?.finish_reason).toBe('stop')
})

it('refuses a wrong key, tools, images and long questions without paying', async () => {
  const { ask, paid, url } = await setup()
  expect((await ask({ messages: HELLO }, 'wrong')).status).toBe(401)
  expect((await fetch(`${url}/models`)).status).toBe(401)
  expect((await ask({ messages: [{ role: 'tool', content: 'x' }] })).status).toBe(400)
  expect((await ask({ messages: [{ role: 'user', content: [{ type: 'image_url' }] }] })).status).toBe(400)
  expect(await (await ask({ messages: [{ role: 'user', content: 'x'.repeat(101) }] })).json()).toMatchObject({ error: { code: 'context_length_exceeded' } })
  expect(paid).toEqual([])
})

it('stops paying at the limit the app set', async () => {
  const { ask, paid } = await setup()
  const answer = await (await ask({ messages: HELLO, max_tokens: 3 })).json()
  // Pieces are sold four at a time here, so one more than the limit arrives.
  expect(answer).toMatchObject({ choices: [{ message: { content: 'abcd' }, finish_reason: 'length' }] })
  expect(paid).toHaveLength(1)
})

it('answers requests one after the other, so none is cut off', async () => {
  const { ask, paid } = await setup()
  const answers = await Promise.all([1, 2, 3].map(async () => (await ask({ messages: HELLO })).json()))
  expect(answers.map((answer) => (answer as { choices: { message: { content: string } }[] }).choices[0]?.message.content)).toEqual(['abcdef', 'abcdef', 'abcdef'])
  expect(paid.at(-1)?.paidBase).toBe(18n)
})

it('says so when the deposit runs out, then still answers the next request', async () => {
  const chain = new t.FakeChain('CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC')
  chain.info.depositedBase = 5n
  const { ask, paid } = await setup({ chain })
  for (const attempt of [1, 2]) {
    const response = await ask({ messages: HELLO })
    expect([attempt, response.status]).toEqual([attempt, 402])
    expect(await response.json()).toMatchObject({ error: { code: 'spend_limit' } })
  }
  // The deposit covers the first piece and not the second.
  expect(paid).toHaveLength(1)
})
