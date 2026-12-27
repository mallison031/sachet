/**
 * Checks the packed bill the way another developer would use it: plain Node, in a project that only
 * installed the package. Run it from that project: node try-package.mjs <this repo>
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkProof, countCharacters, createBill, parseProof, parseStatement, serializeStatement } from 'sachet-bill'
import { readCloseFromHorizon, readSeller } from 'sachet-bill/stellar'

const read = (name) => readFileSync(join(process.argv[2], 'docs', name), 'utf8')
const proof = parseProof(read('sample-proof.json'))
const report = await checkProof(proof, async () => proof.seller)
assert.deepEqual([report.isProven, report.billed, report.received], [true, 12, 10])
const bill = parseStatement(read('sample-statement.json'))
assert.deepEqual(parseStatement(serializeStatement(bill)), bill)
assert.equal(countCharacters('ありがとう 🙂'), 7)
for (const part of [createBill, readCloseFromHorizon, readSeller]) assert.equal(typeof part, 'function')
console.log('The package works on its own')
