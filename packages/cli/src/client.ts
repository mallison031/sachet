import {
  CHANNEL_WASM_HASH,
  commitmentBytes,
  MAX_CHUNK_UNITS,
  minimumDeposit,
  paymentPrice,
  statementSchema,
  termsBytes,
  UNIT_DEFINITION,
  countCharacters,
  claimFrom,
  PIECE_SIGNATURE,
  type OverchargeProof,
  type Statement,
} from '@sachet/core'
import { stellar } from '@stellar/mpp/channel/client'
import type { Keypair } from '@stellar/stellar-sdk'
import { Credential, Store } from 'mppx'
import { Mppx } from 'mppx/client'
import { z } from 'zod'
import { deployChannel, NATIVE_TOKEN, type Signer } from './testnet.js'

/** Longest refund wait a buyer accepts, about a day. */
const MAX_REFUND_WAIT_LEDGERS = 17_280

/** Waits before each try to reconnect in the middle of an answer. */
const RECONNECT_WAITS_MS = [1000, 2000, 4000, 8000]

/** Most messages a gateway accepts in one request. */
const MAX_MESSAGES = 200

const base = z.string().regex(/^\d{1,39}$/).transform(BigInt)
const infoSchema = z.object({
  recipient: z.string(),
  asset: z.string(),
  contractWasmHash: z.string(),
  minRefundWaitLedgers: z.number().int().positive(),
  maxDepositBase: base,
  maxPromptChars: z.number().int().positive(),
  chunkUnits: z.number().int().positive(),
  /** What one unit is. Older gateways do not say. */
  unitDefinition: z.string().optional(),
  /** How the seller signs each piece. Older gateways do not sign. */
  pieceSignature: z.string().optional(),
  model: z.string(),
  /** Who else reads each question, when the model is not beside the gateway. Older gateways do not say. */
  modelHost: z.string().nullish(),
  pricePer1kUnitsBase: base,
  openingFeeBase: base.optional(),
  naira: z.object({ perToken: z.string(), asOf: z.string() }).nullable(),
  /** How long a session stays open without a payment. Older gateways do not say. */
  idleCloseMs: z.number().int().positive().optional(),
})
const sessionSchema = z.object({
  id: z.string(),
  depositBase: base,
  chunkUnits: z.number().int().positive(),
  priceList: z.object({ model: z.string(), pricePer1kUnitsBase: base, openingFeeBase: base.optional() }),
})
const chunkSchema = z.union([
  z.object({ done: z.literal(true) }),
  z.object({
    done: z.literal(false),
    seq: z.number().int().positive(),
    units: z.number().int().positive(),
    text: z.string(),
    paidBase: base,
    sellerSignatureHex: z.string().optional(),
  }),
])
const closeSchema = z.object({ closedTx: z.string().nullable(), statement: statementSchema.nullable() })
/** The part of a payment request that says how much the gateway has been paid so far. */
const paidSoFar = z.object({ methodDetails: z.object({ cumulativeAmount: base }) })
const errorSchema = z.object({ code: z.string(), message: z.string() })

/** What a gateway offers. */
export type GatewayInfo = z.output<typeof infoSchema>

/** An open session, as plain data that can be saved and restored. */
export interface OpenSession {
  id: string
  channelId: string
  openedTx: string
  depositBase: bigint
  chunkUnits: number
  pricePer1kUnitsBase: bigint
  /** Added once, to the first payment. Missing means none. */
  openingFeeBase?: bigint | undefined
  model: string
  /** The account that gets paid, which also signs each piece. Sessions saved before 28 Dec 2026 lack it, and their pieces are not checked for a signature. */
  recipient?: string | undefined
}

/** A piece of the answer that has been paid for. */
export interface PaidChunk {
  seq: number
  units: number
  text: string
  priceBase: bigint
  /** Total paid in the session so far. */
  paidBase: bigint
  /** The seller's signature on this piece. */
  sellerSignatureHex?: string | undefined
}

/** One message of the conversation. */
export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** An error the gateway explained. */
export class GatewayError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

/** The seller billed more characters than it sent, and signed that claim. */
export class OverchargeError extends GatewayError {
  constructor(
    readonly proof: OverchargeProof,
    /** The piece itself. It was paid for, so it belongs in the buyer's own record. */
    readonly chunk: PaidChunk,
  ) {
    const { units } = proof.piece
    super('wrong_charge', `The seller billed ${units} ${units === 1 ? 'character' : 'characters'} but sent ${countCharacters(proof.text)}. You hold proof, signed by the seller. Close this session.`)
  }
}

/** Reads a gateway's terms, and refuses ones that could cost the buyer the deposit. */
export async function readGatewayInfo(url: string): Promise<GatewayInfo> {
  const info = infoSchema.parse(await readJson(await fetch(`${url}/v1/config`)))
  if (info.contractWasmHash !== CHANNEL_WASM_HASH) {
    throw new GatewayError('unknown_contract', 'This seller asks for a contract Sachet does not know.')
  }
  if (info.asset !== NATIVE_TOKEN) {
    throw new GatewayError('unknown_asset', 'This seller asks for a token Sachet does not support.')
  }
  if (info.unitDefinition !== UNIT_DEFINITION) {
    throw new GatewayError('unknown_unit', 'This seller does not charge by the character, so Sachet cannot check its count.')
  }
  if (info.pieceSignature !== PIECE_SIGNATURE) {
    throw new GatewayError('unsigned_pieces', 'This seller does not sign what it sends, so you could not prove a wrong count.')
  }
  if (info.chunkUnits > MAX_CHUNK_UNITS) {
    throw new GatewayError('large_chunks', `This seller sells more than ${MAX_CHUNK_UNITS} characters at a time, which puts too much of your deposit at risk.`)
  }
  if (info.minRefundWaitLedgers > MAX_REFUND_WAIT_LEDGERS) {
    throw new GatewayError('long_wait', 'This seller could lock your deposit for more than a day.')
  }
  return info
}

/**
 * Deposits into a new channel and registers it with the gateway.
 * `onSigned` gets the signed deposit before it is sent, for `finishDeployment` after a crash.
 */
export async function openSession(
  url: string,
  info: GatewayInfo,
  keys: { funder: Keypair | Signer; commitmentKey: Keypair },
  depositBase: bigint,
  onDeployed: (channelId: string, openedTx: string) => void = () => undefined,
  onSigned?: (transactionXdr: string) => void,
): Promise<OpenSession> {
  if (depositBase < minimumDeposit(info.chunkUnits, info)) {
    throw new GatewayError('deposit_too_small', 'This deposit is too small to buy anything here.')
  }
  const { channel: channelId, openHash: openedTx } = await deployChannel({
    wasmHash: Buffer.from(CHANNEL_WASM_HASH, 'hex'),
    funder: keys.funder,
    recipient: info.recipient,
    commitmentKey: keys.commitmentKey,
    depositBase,
    refundWaitingLedgers: info.minRefundWaitLedgers,
  }, onSigned)
  onDeployed(channelId, openedTx)
  return registerChannel(url, info, keys.commitmentKey, channelId, openedTx)
}

/**
 * Registers a funded channel and signs the advertised price list, so the bill can prove it later.
 * Calling it again returns the same session.
 */
export async function registerChannel(
  url: string,
  info: Pick<GatewayInfo, 'pricePer1kUnitsBase' | 'openingFeeBase' | 'chunkUnits' | 'model' | 'recipient'>,
  commitmentKey: Keypair,
  channelId: string,
  openedTx: string,
): Promise<OpenSession> {
  const sign = (bytes: Buffer) => Buffer.from(commitmentKey.sign(bytes)).toString('hex')
  const priceList = { model: info.model, pricePer1kUnitsBase: info.pricePer1kUnitsBase, openingFeeBase: info.openingFeeBase, unitDefinition: UNIT_DEFINITION }
  const body = {
    channelId,
    openedTx,
    zeroSignatureHex: sign(commitmentBytes(channelId, 0n)),
    termsSignatureHex: sign(termsBytes({ channelId, openedTx, chunkUnits: info.chunkUnits, priceList })),
  }
  const session = sessionSchema.parse(await post(`${url}/v1/sessions`, body))
  const { pricePer1kUnitsBase, openingFeeBase, model } = session.priceList
  if (pricePer1kUnitsBase > info.pricePer1kUnitsBase || (openingFeeBase ?? 0n) > (info.openingFeeBase ?? 0n)) {
    throw new GatewayError('price_changed', 'The seller raised its price after you opened the session.')
  }
  const { id, depositBase, chunkUnits } = session
  if (chunkUnits > info.chunkUnits) {
    throw new GatewayError('chunk_size_changed', 'The seller now sells more characters at a time than it advertised.')
  }
  return { id, channelId, openedTx, depositBase, chunkUnits, pricePer1kUnitsBase, openingFeeBase, model, recipient: info.recipient }
}

/** Drops the oldest messages until the rest fit the gateway's limits. Always keeps the last one. */
export function fitHistory(messages: Message[], maxChars: number): Message[] {
  let total = 0
  let start = messages.length
  while (start > 0 && messages.length - start < MAX_MESSAGES) {
    total += messages[start - 1]?.content.length ?? 0
    if (total > maxChars && start < messages.length) break
    start--
  }
  return messages.slice(start)
}

/** Buys answers in an open session and closes it. */
export interface Buyer {
  /** Asks a question and pays for the answer as it arrives. Stop by leaving the loop. */
  ask: (messages: Message[]) => AsyncGenerator<PaidChunk>
  close: () => Promise<{ closedTx: string | null; statement: Statement | null }>
}

/** A payment that was signed for one chunk. */
interface Payment {
  amount: bigint
  /** Everything signed for in the session, with this payment. */
  total: bigint
  isFirst: boolean
}

/**
 * Creates the paying side of a session. It never signs for more than the
 * agreed price of a full chunk, plus the opening charge on the first payment. Keep `store` between runs, it holds the total signed so far.
 * When the connection drops in the middle of an answer it reconnects, and never pays for another chunk while a paid one is missing.
 */
export function createBuyer(
  url: string,
  session: OpenSession,
  commitmentKey: Keypair,
  store: Store.Store = Store.memory(),
  reconnectWaitsMs: readonly number[] = RECONNECT_WAITS_MS,
): Buyer {
  const path = `${url}/v1/sessions/${session.id}`
  // Also covers sessions a browser saved before the size was checked.
  const maxUnits = Math.min(session.chunkUnits, MAX_CHUNK_UNITS)
  let signed: Payment | null = null
  /** Signed for, but its text has not arrived. */
  let missing: Payment | null = null
  /** Why this seller cannot be trusted any more. Nothing more is bought from it in this session. */
  let refusal: GatewayError | null = null
  const refuse = (error: GatewayError) => (refusal = error)
  const mppx = Mppx.create({
    polyfill: false,
    maxPaymentRetries: 1,
    methods: [
      stellar.channel({
        commitmentKey,
        allowedChannels: [session.channelId],
        network: 'stellar:testnet',
        store,
      }),
    ],
    onChallenge: async (challenge, { createCredential }) => {
      const amount = base.parse(challenge.request['amount'])
      // The SDK signs from the lower of the gateway's total and its own. So when the gateway says
      // zero, the signed total cannot pass one chunk and one opening charge, however often it asks.
      const gatewayTotal = paidSoFar.safeParse(challenge.request).data?.methodDetails.cumulativeAmount
      const isFirst = gatewayTotal === 0n
      if (amount > paymentPrice(isFirst, maxUnits, session)) {
        throw new GatewayError('overpriced', 'The seller asked for more than the agreed price.')
      }
      // While a chunk is missing, only the same total may be signed again. More would pay for a second chunk.
      if (missing && (gatewayTotal === undefined || gatewayTotal + amount > missing.total)) throw lostPiece()
      const credential = await createCredential()
      const { payload } = Credential.deserialize<{ amount: string }>(credential)
      signed = { amount, total: base.parse(payload.amount), isFirst }
      return credential
    },
  })

  /** Asks again for a chunk that was paid for. Returns null when the gateway does not have it. */
  const resend = async ({ total }: Payment) => {
    try {
      const chunk = chunkSchema.parse(await readJson(await fetch(`${path}/last-chunk`)))
      // A lower total is an earlier chunk, so this payment never arrived.
      return !chunk.done && chunk.paidBase >= total ? chunk : null
    } catch (error) {
      // Older gateways answer not_found.
      if (error instanceof GatewayError && ['nothing_to_resend', 'not_found'].includes(error.code)) return null
      throw error
    }
  }

  /** Gets the next chunk and the payment made for it. Reconnects when the connection drops. */
  const nextChunk = async () => {
    for (let attempt = 0; ; attempt++) {
      // A piece sent without a payment request must not pass as paid for at the last price.
      signed = null
      try {
        const resent = missing && (await resend(missing))
        if (resent) return { chunk: resent, payment: missing }
        const chunk = chunkSchema.parse(await readJson(await mppx.fetch(`${path}/chunk`, { method: 'POST' })))
        if (chunk.done && missing) throw lostPiece()
        // The answer ended in reply to a payment, so the browser sent it twice and lost the first reply.
        if (chunk.done && signed) throw new GatewayError('unreachable', 'The connection dropped. Try again.')
        return { chunk, payment: signed as Payment | null }
      } catch (error) {
        missing = signed ?? missing
        const waitMs = reconnectWaitsMs[attempt]
        if (!isDropped(error) || waitMs === undefined) throw error
        await new Promise((resolve) => setTimeout(resolve, waitMs))
      }
    }
  }

  return {
    async *ask(messages) {
      if (refusal) throw refusal
      // Asking again is the buyer's own choice to go on without a chunk that was lost.
      missing = null
      await post(`${path}/chat`, { messages })
      for (;;) {
        const { chunk, payment } = await nextChunk()
        if (chunk.done) return
        missing = null
        const { seq, units, text, paidBase, sellerSignatureHex } = chunk
        const claim = session.recipient && claimFrom(session.recipient, session.channelId, UNIT_DEFINITION, { ...chunk, priceBase: payment?.amount ?? 0n })
        // The buyer counts the text, so a padded count is caught here, before the next payment.
        const counted = countCharacters(text)
        if (claim && units > counted) {
          throw refuse(new OverchargeError(claim, { seq, units, text, paidBase, priceBase: claim.piece.priceBase, sellerSignatureHex }))
        }
        const priceBase = paymentPrice(payment?.isFirst ?? false, units, session)
        if (payment?.amount !== priceBase || payment.total !== paidBase || units > maxUnits || units !== counted) {
          throw refuse(new GatewayError('wrong_charge', 'The seller charged for something it did not send. Close this session.'))
        }
        if (!claim && session.recipient) {
          throw refuse(new GatewayError('unsigned_piece', 'The seller did not sign what it sent. Close this session.'))
        }
        yield { seq, units, text, paidBase, priceBase, sellerSignatureHex }
      }
    },
    async close() {
      const closed = closeSchema.parse(await post(`${path}/close`))
      if (closed.statement && closed.statement.session.channelId !== session.channelId) {
        throw new GatewayError('wrong_statement', 'The seller sent a bill for a different session.')
      }
      return closed
    },
  }
}

function lostPiece(): GatewayError {
  return new GatewayError('lost_piece', 'A piece you paid for was lost when the connection dropped. You can ask again.')
}

/**
 * Tells a lost connection from an answer the gateway meant to give. Browsers and Node report one as a TypeError.
 * Browsers may also send the payment again by themselves, and the gateway refuses the repeat as a wrong voucher.
 */
function isDropped(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof GatewayError && ['unreachable', 'wrong_voucher'].includes(error.code))
}

async function post(url: string, body: object = {}): Promise<unknown> {
  return readJson(
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
}

async function readJson(response: Response): Promise<unknown> {
  // Null also means the connection dropped halfway through the reply.
  const body: unknown = await response.json().catch(() => null)
  if (response.ok && body !== null) return body
  const known = errorSchema.safeParse(body)
  if (known.success) throw new GatewayError(known.data.code, known.data.message)
  throw new GatewayError('unreachable', 'The seller is not answering. Try again in a minute.')
}
