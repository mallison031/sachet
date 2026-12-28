import { readFile } from 'node:fs/promises'
import { checkProof, hasNotes, isProof, parseProof, parseStatement, verifyStatement, type Check, type CloseReader, type SellerReader } from '@sachet/core'
import { z } from 'zod'
import { readSeller as readSellerFromTestnet } from './testnet.js'

/** Exit codes: verified, does not match, and could not be checked. */
export const EXIT = { pass: 0, fail: 1, unchecked: 2 } as const

type Print = (line: string) => void

/** Checks a statement or a proof of overcharging, prints a report and returns the exit code. */
export async function runVerify(
  path: string,
  readClose: CloseReader,
  print: Print,
  readSeller: SellerReader = readSellerFromTestnet,
): Promise<number> {
  let json: string
  try {
    json = await readFile(path, 'utf8')
  } catch {
    print(`Could not read ${path}`)
    return EXIT.unchecked
  }
  return isProof(json) ? reportProof(json, readSeller, print) : reportStatement(json, readClose, print)
}

async function reportStatement(json: string, readClose: CloseReader, print: Print): Promise<number> {
  const statement = readFileAs('statement', () => parseStatement(json), print)
  if (!statement) return EXIT.fail
  return askingStellar(print, async () => {
    const report = await verifyStatement(statement, readClose)
    printChecks(report.checks, print)
    const passed = hasNotes(report) ? 'PASS  The payments match the chain, but part of this bill is not proven' : 'PASS  The statement matches the chain'
    print(report.ok ? passed : 'FAIL  Do not trust this statement')
    return report.ok
  })
}

async function reportProof(json: string, readSeller: SellerReader, print: Print): Promise<number> {
  const proof = readFileAs('proof', () => parseProof(json), print)
  if (!proof) return EXIT.fail
  return askingStellar(print, async () => {
    const { isProven, billed, received, checks } = await checkProof(proof, readSeller)
    printChecks(checks, print)
    print(isProven ? `PROVEN  ${proof.seller} billed ${billed} characters for a piece that holds ${received}` : 'NOT PROVEN  This file does not show that the seller billed too much')
    return isProven
  })
}

/** Reads a file's contents, or prints what is wrong with them. */
function readFileAs<T>(kind: string, read: () => T, print: Print): T | null {
  try {
    return read()
  } catch (error) {
    print(`FAIL  This is not a valid ${kind}`)
    if (error instanceof z.ZodError) print(z.prettifyError(error))
    return null
  }
}

/** Runs a check that needs Stellar. When Stellar cannot be reached it neither passes nor fails. */
async function askingStellar(print: Print, check: () => Promise<boolean>): Promise<number> {
  try {
    return (await check()) ? EXIT.pass : EXIT.fail
  } catch (error) {
    print(`Could not check the chain: ${error instanceof Error ? error.message : 'unknown error'}`)
    return EXIT.unchecked
  }
}

function printChecks(checks: Check[], print: Print): void {
  for (const { name, problems, note } of checks) {
    print(`${problems.length > 0 ? 'FAIL' : note ? 'note' : 'ok  '}  ${name}`)
    if (note) print(`      ${note}`)
    for (const problem of problems) print(`      ${problem}`)
  }
}
