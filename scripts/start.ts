/**
 * Runs everything on this computer: sets up testnet on the first run, then
 * starts the gateway, the web app and, when .env asks for it, the stand-in model.
 *
 *   pnpm start
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { access } from 'node:fs/promises'

const STAND_IN_PORT = '11435'
const children: ChildProcess[] = []
let stopping = false

function run(script: string): ChildProcess {
  const child = spawn('pnpm', ['-s', script], { stdio: 'inherit' })
  children.push(child)
  return child
}

function stop(code: number): void {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) child.kill('SIGTERM')
}

const hasEnv = await access('.env').then(
  () => true,
  () => false,
)
if (!hasEnv) {
  const code = await new Promise((resolve) => run('setup:testnet').once('exit', resolve))
  if (code !== 0) process.exit(1)
  children.length = 0
}
process.loadEnvFile('.env')

process.once('SIGINT', () => stop(0))
process.once('SIGTERM', () => stop(0))
const usesStandIn = new URL(process.env['UPSTREAM_BASE_URL'] || 'http://localhost').port === STAND_IN_PORT
for (const script of [...(usesStandIn ? ['stub-model'] : []), 'dev:gateway', 'dev:web']) {
  run(script).once('exit', (code) => {
    if (!stopping) console.error(`${script} stopped, so everything is stopping`)
    stop(code ?? 1)
  })
}
console.log('Open http://localhost:5173 when the web app is ready. Press Ctrl+C to stop.')
