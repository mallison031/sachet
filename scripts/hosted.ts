/**
 * Starts the gateway and the built web app on a server, in one process.
 * Keys and open sessions live in the data folder, which must outlast a restart.
 * The first start makes the keys there. Settings given by the host win over that file.
 *
 *   DATA_DIR=/data UPSTREAM_BASE_URL=... UPSTREAM_MODEL=... HOSTED_UNIT_CAP=... node --import tsx scripts/hosted.ts
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const dataDir = process.env['DATA_DIR'] || process.env['RAILWAY_VOLUME_MOUNT_PATH']
const problems = ['UPSTREAM_BASE_URL', 'UPSTREAM_MODEL'].filter((name) => !process.env[name]).map((name) => `${name} is not set.`)
if (!dataDir) {
  problems.unshift('No data folder. Attach a volume, or set DATA_DIR. Without one, a restart would lose the keys that collect payments.')
} else if (!existsSync(dataDir)) {
  problems.unshift(`The data folder ${dataDir} does not exist.`)
}
if (!dataDir || problems.length > 0) {
  console.error(`Cannot start. See docs/HOSTING.md.\n${problems.map((problem) => `  ${problem}`).join('\n')}`)
  process.exit(1)
}

process.env['ENV_FILE'] = join(dataDir, '.env')
process.env['DATABASE_PATH'] = join(dataDir, 'sachet.db')
process.env['WEB_DIR'] ||= 'apps/web/dist'
process.env['LISTEN_HOST'] ||= '0.0.0.0'
// The host's own proxy stands in front of the gateway.
process.env['TRUSTED_PROXIES'] ||= '1'

// Each file runs when it is imported. The gateway needs the keys that setup makes.
await import('./setup.js')
await import('../apps/gateway/src/index.js')
