/**
 * A stand-in for a real model, for trying the gateway without one.
 * It repeats a fixed text and says so.
 *
 *   pnpm stub-model    then set UPSTREAM_BASE_URL=http://localhost:11435/v1
 */
import { createServer } from 'node:http'

const PORT = 11435
const ANSWER =
  'This is a stand-in model, not a real one. It sends the same words every time, one word per piece, so you can watch each chunk being paid for before it appears.'

createServer(async (request, response) => {
  request.resume()
  if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  for (const word of ANSWER.split(' ')) {
    response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `${word} ` } }] })}\n\n`)
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  response.end('data: [DONE]\n\n')
}).listen(PORT, '127.0.0.1', () => console.log(`Stand-in model on http://localhost:${PORT}/v1`))
