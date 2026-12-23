import { splitDeposit } from './pricing.js'
import { statementSchema, type Chunk, type Statement, type StatementSession, type Voucher } from './types.js'

/** Everything a statement is built from. */
export interface StatementInput {
  session: StatementSession
  chunks: Chunk[]
  vouchers: Voucher[]
  closeTxHash: string
  /** Passed in so the same input always gives the same statement. */
  generatedAt: string
}

/** Builds the bill for a closed session. */
export function buildStatement(input: StatementInput): Statement {
  const { session, chunks, vouchers } = input
  const highest = vouchers.at(-1)
  if (!highest) throw new Error('A statement needs at least one voucher')
  return {
    schemaVersion: 1,
    session,
    chunks,
    vouchers,
    totals: {
      units: chunks.reduce((sum, chunk) => sum + chunk.units, 0),
      ...splitDeposit(session.depositBase, highest.cumulativeBase),
    },
    close: { txHash: input.closeTxHash },
    generatedAt: input.generatedAt,
  }
}

/** Writes a statement as JSON, with base units as decimal strings. */
export function serializeStatement(statement: Statement): string {
  const toText = (_key: string, value: unknown) =>
    typeof value === 'bigint' ? value.toString() : value
  return `${JSON.stringify(statement, toText, 2)}\n`
}

/** Reads statement JSON. Throws when it is not valid JSON or does not fit the schema. */
export function parseStatement(json: string): Statement {
  return statementSchema.parse(JSON.parse(json))
}
