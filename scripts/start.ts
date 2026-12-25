/**
 * Runs everything on this computer: sets up testnet on the first run, then
 * starts the gateway and the web app. When .env asks for the stand-in model, a
 * real one is used instead if Ollama is running here with one installed.
 *
 *   pnpm start
 *   pnpm start --stand-in    always use the stand-in model
 *   pnpm start --public      one address for the page and the gateway, ready for a tunnel
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { access } from 'node:fs/promises'
import { createServer } from 'node:net'
import { findLocalModel } from '../apps/gateway/src/local-model.js'

const STAND_IN_PORT = '11435'
const DEFAULT_WEB_PORT = '5173'
const READY_TRIES = 60
const READY_PAUSE_MS = 500
const isPublic = process.argv.includes('--public')
const children: ChildProcess[] = []
let stopping = false

function run(script: string): ChildProcess {
  const child = spawn('pnpm', ['-s', script], { stdio: 'inherit' })
  children.push(child)
  return child
}

/** Runs a script to the end. Leaves if it fails. */
async function finish(script: string): Promise<void> {
  const code = await new Promise((resolve) => run(script).once('exit', resolve))
  if (code !== 0) process.exit(1)
  children.length = 0
}

function stop(code: number): void {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) child.kill('SIGTERM')
}

/** Whether the web app can listen on this port. */
function isFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer()
    probe.once('error', () => resolve(false))
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)))
  })
}

const hasEnv = await access('.env').then(
  () => true,
  () => false,
)
if (!hasEnv) await finish('setup:testnet')
process.loadEnvFile('.env')
const webPort = process.env['WEB_PORT'] || DEFAULT_WEB_PORT
if (!isPublic && !(await isFree(Number(webPort)))) {
  console.error(`Port ${webPort} is already in use. Pick another one, like this: WEB_PORT=${Number(webPort) + 1} pnpm start`)
  process.exit(1)
}
if (isPublic) {
  await finish('build:web')
  process.env['WEB_DIR'] = 'apps/web/dist'
  process.env['TRUSTED_PROXIES'] = '1'
}

process.once('SIGINT', () => stop(0))
process.once('SIGTERM', () => stop(0))
const asksForStandIn = new URL(process.env['UPSTREAM_BASE_URL'] || 'http://localhost').port === STAND_IN_PORT
const local = asksForStandIn && !process.argv.includes('--stand-in') ? await findLocalModel() : null
if (local) {
  // These win over .env in the gateway, which this starts.
  process.env['UPSTREAM_BASE_URL'] = local.baseUrl
  process.env['UPSTREAM_MODEL'] = local.name
}
process.env['GATEWAY_URL'] ??= `http://127.0.0.1:${process.env['PORT'] || '8787'}`

function start(script: string): void {
  run(script).once('exit', (code) => {
    if (!stopping) console.error(`${script} stopped, so everything is stopping`)
    stop(code ?? 1)
  })
}

/** Waits for the gateway, so the page never opens before it can answer. */
async function gatewayIsReady(): Promise<void> {
  for (let attempt = 0; attempt < READY_TRIES && !stopping; attempt++) {
    const response = await fetch(`${process.env['GATEWAY_URL']}/v1/config`).catch(() => null)
    if (response?.ok) return
    await new Promise((resolve) => setTimeout(resolve, READY_PAUSE_MS))
  }
}

if (asksForStandIn && !local) start('stub-model')
start('dev:gateway')
await gatewayIsReady()
if (!stopping) {
  if (!isPublic) start('dev:web')
  console.log(
    local
      ? `Answers come from ${local.name}, running on this computer.`
      : asksForStandIn
        ? 'Answers are a fixed practice text. For real ones, see "Use a real model" in README.md.'
        : `Answers come from ${process.env['UPSTREAM_MODEL']}.`,
  )
  console.log(
    isPublic
      ? `Open ${process.env['GATEWAY_URL']}, or point a tunnel at it. See docs/SELLING.md. Press Ctrl+C to stop.`
      : `Open http://127.0.0.1:${webPort}. Press Ctrl+C to stop.`,
  )
}
