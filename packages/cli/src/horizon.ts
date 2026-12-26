import type { CloseReader, CloseRecord, Transfer } from '@sachet/core'
import { Asset, Networks, scValToNative, xdr } from '@stellar/stellar-sdk'
import { z } from 'zod'

const HORIZON_URL = 'https://horizon-testnet.stellar.org'
const TIMEOUT_MS = 15_000
const STROOP_DIGITS = 7

const balanceChange = z.object({
  type: z.string(),
  asset_type: z.string(),
  asset_code: z.string().optional(),
  asset_issuer: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  amount: z.string().regex(/^\d+\.\d{7}$/),
})
const operationsPage = z.object({
  _embedded: z.object({
    records: z.array(
      z.object({
        transaction_successful: z.boolean(),
        type: z.string(),
        parameters: z.array(z.object({ value: z.string() })).nullish(),
        asset_balance_changes: z.array(balanceChange).nullish(),
      }),
    ),
  }),
})
const closeCall = z.tuple([z.string(), z.literal('close'), z.bigint(), z.instanceof(Uint8Array)])

/** Turns a Horizon operations page into a close record, or null when it is not a channel close. */
export function parseCloseOperations(page: unknown): CloseRecord | null {
  const [operation, ...others] = operationsPage.parse(page)._embedded.records
  if (!operation || others.length > 0 || operation.type !== 'invoke_host_function') return null
  const call = closeCall.safeParse(
    operation.parameters?.map(({ value }) => scValToNative(xdr.ScVal.fromXdr(value, 'base64'))),
  )
  if (!call.success) return null
  const [channelId, , amountBase, signature] = call.data
  return {
    successful: operation.transaction_successful,
    channelId,
    amountBase,
    signatureHex: Buffer.from(signature).toString('hex'),
    transfers: (operation.asset_balance_changes ?? []).map(toTransfer),
  }
}

/** Reads closing transactions from testnet Horizon, which keeps older history than the RPC. */
export const readCloseFromHorizon: CloseReader = async (txHash) => {
  const response = await fetch(`${HORIZON_URL}/transactions/${txHash}/operations`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Stellar's public record is not answering. Wait a minute, then try again. (Horizon ${response.status})`)
  return parseCloseOperations(await response.json())
}

/** Waits for a new closing transaction to appear, because Horizon can lag behind the network. */
export function patiently(readClose: CloseReader, attempts = 8, pauseMs = 2000): CloseReader {
  return async (txHash) => {
    for (let attempt = 1; ; attempt++) {
      const record = await readClose(txHash)
      if (record || attempt >= attempts) return record
      await new Promise((resolve) => setTimeout(resolve, pauseMs))
    }
  }
}

function toTransfer(change: z.infer<typeof balanceChange>): Transfer {
  const asset =
    change.asset_type === 'native'
      ? Asset.native()
      : new Asset(change.asset_code ?? '', change.asset_issuer)
  return {
    from: change.from ?? '',
    to: change.to ?? '',
    asset: asset.contractId(Networks.TESTNET),
    amountBase: toStroops(change.amount),
  }
}

/** Horizon always prints seven decimals, so dropping the point gives stroops exactly. */
function toStroops(amount: string): bigint {
  const [whole = '0', fraction = ''] = amount.split('.')
  return BigInt(whole + fraction.padEnd(STROOP_DIGITS, '0'))
}
