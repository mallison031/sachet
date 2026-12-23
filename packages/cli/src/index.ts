import { readCloseFromHorizon } from './horizon.js'
import { EXIT, runVerify } from './verify.js'

const [command, path] = process.argv.slice(2)
if (command === 'verify' && path) {
  process.exitCode = await runVerify(path, readCloseFromHorizon, console.log)
} else {
  console.error('Usage: pnpm verify <statement.json>')
  process.exitCode = EXIT.unchecked
}
