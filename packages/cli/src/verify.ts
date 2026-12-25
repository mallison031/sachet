import { readFile } from 'node:fs/promises'
import { hasNotes, parseStatement, verifyStatement, type CloseReader, type Statement } from '@sachet/core'
import { z } from 'zod'

/** Exit codes: verified, does not match, and could not be checked. */
export const EXIT = { pass: 0, fail: 1, unchecked: 2 } as const

/** Verifies a statement file, prints a report and returns the exit code. */
export async function runVerify(
  path: string,
  readClose: CloseReader,
  print: (line: string) => void,
): Promise<number> {
  let json: string
  try {
    json = await readFile(path, 'utf8')
  } catch {
    print(`Could not read ${path}`)
    return EXIT.unchecked
  }

  let statement: Statement
  try {
    statement = parseStatement(json)
  } catch (error) {
    print('FAIL  This is not a valid statement')
    if (error instanceof z.ZodError) print(z.prettifyError(error))
    return EXIT.fail
  }

  try {
    const report = await verifyStatement(statement, readClose)
    for (const { name, problems, note } of report.checks) {
      print(`${problems.length > 0 ? 'FAIL' : note ? 'note' : 'ok  '}  ${name}`)
      if (note) print(`      ${note}`)
      for (const problem of problems) print(`      ${problem}`)
    }
    const passed = hasNotes(report) ? 'PASS  The payments match the chain, but the prices are not proven' : 'PASS  The statement matches the chain'
    print(report.ok ? passed : 'FAIL  Do not trust this statement')
    return report.ok ? EXIT.pass : EXIT.fail
  } catch (error) {
    print(`Could not check the chain: ${error instanceof Error ? error.message : 'unknown error'}`)
    return EXIT.unchecked
  }
}
