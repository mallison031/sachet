/**
 * Packs the bill, its checker and the seller's add-on as a normal JavaScript package, so other
 * projects can install it without this repo. `pnpm build:pages` puts it beside the public page:
 *
 *   npm install https://sachet-bill.vercel.app/sachet-bill.tgz
 */
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const NAME = 'sachet-bill'
const VERSION = '0.1.1'
const OUT = resolve('apps/web/dist/pages')
/** The only parts that talk to Stellar. They look up closing transactions and who a channel pays. */
const STELLAR_FILES = ['packages/cli/src/horizon.ts', 'packages/cli/src/testnet.ts']

const README = `# ${NAME}

A bill for anything sold in small pieces over a Stellar payment channel. Both sides sign it, and anyone can check it.
Testnet only. Not audited.

\`\`\`js
import { parseStatement, verifyStatement } from '${NAME}'
import { readCloseFromHorizon } from '${NAME}/stellar'

const report = await verifyStatement(parseStatement(json), readCloseFromHorizon)
console.log(report.ok)
\`\`\`

To give your own buyers a bill, use \`createBill\`. The guide: https://github.com/mallison031/sachet/blob/main/docs/BILL_FORMAT.md
`

const compile = (files: string[], rootDir: string, outDir: string) =>
  execFileSync(process.execPath, [
    resolve('node_modules/typescript/bin/tsc'), '--ignoreConfig', ...files, '--rootDir', rootDir, '--outDir', outDir,
    '--declaration', '--module', 'esnext', '--moduleResolution', 'bundler', '--target', 'es2023', '--strict', '--skipLibCheck', '--types', 'node',
  ], { stdio: 'inherit' })

const folder = await mkdtemp(join(tmpdir(), `${NAME}-`))
try {
  compile(['packages/core/src/index.ts'], 'packages/core/src', join(folder, 'dist'))
  const readers = join(folder, 'dist/stellar')
  compile(STELLAR_FILES, 'packages/cli/src', readers)
  for (const file of await readdir(join(folder, 'dist'), { recursive: true })) {
    if (!/\.(js|d\.ts)$/.test(file)) continue
    const path = join(folder, 'dist', file)
    // Inside the package the core sits one folder up, not in a package of its own.
    const text = (await readFile(path, 'utf8')).replaceAll("'@sachet/core'", "'../index.js'")
    // Newer TypeScript versions only know Buffer when a file asks for it.
    await writeFile(path, file.endsWith('.d.ts') && text.includes('Buffer') ? `/// <reference types="node" />\n${text}` : text)
  }
  const exported = "export { patiently, readCloseFromHorizon } from './horizon.js'\nexport { readSeller } from './testnet.js'\n"
  await Promise.all(['index.js', 'index.d.ts'].map((file) => writeFile(join(readers, file), exported)))

  const { dependencies } = JSON.parse(await readFile('packages/core/package.json', 'utf8')) as { dependencies: Record<string, string> }
  await writeFile(join(folder, 'package.json'), JSON.stringify({
    name: NAME,
    version: VERSION,
    description: 'A bill for anything sold in small pieces over a Stellar payment channel. Both sides sign it, and anyone can check it.',
    license: 'MIT',
    repository: 'github:mallison031/sachet',
    type: 'module',
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
      './stellar': { types: './dist/stellar/index.d.ts', default: './dist/stellar/index.js' },
    },
    files: ['dist'],
    dependencies: { ...dependencies, '@types/node': '*' },
  }, null, 2))
  await writeFile(join(folder, 'README.md'), README)
  await cp('LICENSE', join(folder, 'LICENSE'))

  execFileSync('npm', ['pack', '--silent'], { cwd: folder, stdio: ['ignore', 'ignore', 'inherit'] })
  await mkdir(OUT, { recursive: true })
  await rename(join(folder, `${NAME}-${VERSION}.tgz`), join(OUT, `${NAME}.tgz`))
  console.log(`Packed ${NAME} ${VERSION} into ${join(OUT, `${NAME}.tgz`)}`)
} finally {
  await rm(folder, { recursive: true })
}
