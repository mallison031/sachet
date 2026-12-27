import { signPiece } from '@sachet/core'
import { Keypair } from '@stellar/stellar-sdk'
import { testnetChain } from './channel.js'
import { loadConfig } from './config.js'
import { createApp } from './server.js'
import { SessionService, type Dependencies } from './sessions.js'
import { GatewayStore } from './store.js'
import { openAiUpstream } from './upstream.js'

const config = loadConfig(process.env)
const signer = Keypair.fromSecret(config.GATEWAY_SIGNER_SECRET)
const store = new GatewayStore(config.DATABASE_PATH)
const deps: Dependencies = {
  config,
  store,
  chain: testnetChain(config.STELLAR_RPC_URL, signer),
  upstream: openAiUpstream({
    baseUrl: config.UPSTREAM_BASE_URL,
    apiKey: config.UPSTREAM_API_KEY,
    model: config.UPSTREAM_MODEL,
    maxUnits: config.MAX_UNITS_PER_REQUEST,
    reasoningEffort: config.UPSTREAM_REASONING_EFFORT,
    reportUsage: config.HOSTED_UNIT_CAP !== undefined,
  }),
  recipient: signer.publicKey(),
  signPiece: (...piece) => signPiece(signer, ...piece),
  log: (message) => console.log(`${new Date().toISOString()} ${message}`),
}
const sessions = new SessionService(deps)
const server = createApp(deps, sessions).listen(config.PORT, config.LISTEN_HOST, (error?: NodeJS.ErrnoException) => {
  // Express reports a failed start here too.
  if (error) {
    const isTaken = error.code === 'EADDRINUSE'
    console.error(isTaken ? `Port ${config.PORT} is already in use. Set PORT in .env to another number, such as 8790, and start again.` : `The gateway could not start: ${error.message}`)
    process.exit(1)
  }
  deps.log(`Gateway on http://localhost:${config.PORT}, model ${config.UPSTREAM_MODEL}, payments to ${deps.recipient}`)
})

let stopping = false
/** Closes started and idle sessions, then waits and checks again. Runs at once to finish interrupted closes. */
async function watchCloses(): Promise<void> {
  while (!stopping) {
    await sessions
      .settleStartedCloses()
      .catch((error: unknown) => deps.log(`Close check failed: ${error instanceof Error ? error.message : 'unknown'}`))
    await sessions
      .closeIdleSessions()
      .catch((error: unknown) => deps.log(`Idle check failed: ${error instanceof Error ? error.message : 'unknown'}`))
    await new Promise((resolve) => setTimeout(resolve, config.CLOSE_CHECK_MS).unref())
  }
}
void watchCloses()

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopping = true
    sessions.stop()
    server.close(() => store.close())
  })
}
