import { GatewayError, OverchargeError, type Buyer, type GatewayInfo, type PaidChunk } from './client.js'

/** How to open and finish the sessions behind one deposit. */
export interface RenewOptions {
  /** The session that is open now. */
  buyer: Buyer
  depositBase: bigint
  /** Smallest deposit that still buys something. */
  minimumBase: bigint
  /** Opens another session with this deposit. */
  open: (depositBase: bigint) => Promise<Buyer>
  /** Closes a session and saves its bill. */
  finish: (buyer: Buyer, received: PaidChunk[]) => Promise<void>
}

/** Buys answers across sessions. */
export interface RenewingBuyer extends Pick<Buyer, 'ask'> {
  /** Finishes the last session. No more are opened after this. */
  stop: () => Promise<void>
}

/**
 * Keeps buying after the gateway closes an idle session. The next question saves the old bill,
 * then opens a session with only what was left, so all sessions together never spend more than
 * the first deposit. Ask one question at a time.
 */
export function createRenewingBuyer({ buyer, depositBase, minimumBase, open, finish }: RenewOptions): RenewingBuyer {
  let received: PaidChunk[] = []
  let leftBase = depositBase
  let isFinished = false
  let isStopped = false
  let renewal: Promise<void> = Promise.resolve()

  async function renew(): Promise<void> {
    // After a failed opening the money may be locked already, so this never tries twice.
    if (isFinished) throw new GatewayError('session_closed', 'A new session could not be opened. Restart pnpm proxy.')
    await finish(buyer, received)
    isFinished = true
    if (leftBase < minimumBase) throw new GatewayError('spend_limit', 'The deposit is used up. Restart pnpm proxy to make a new one.')
    if (isStopped) return
    buyer = await open(leftBase)
    received = []
    isFinished = false
  }

  async function* buy(messages: Parameters<Buyer['ask']>[0]): AsyncGenerator<PaidChunk> {
    const record = (chunk: PaidChunk) => {
      received.push(chunk)
      leftBase -= chunk.priceBase
    }
    try {
      for await (const chunk of buyer.ask(messages)) {
        record(chunk)
        yield chunk
      }
    } catch (error) {
      if (error instanceof OverchargeError) record(error.chunk)
      throw error
    }
  }

  return {
    async *ask(messages) {
      try {
        // A closed session refuses the question itself, before any piece is paid for.
        return yield* buy(messages)
      } catch (error) {
        if (!(error instanceof GatewayError) || error.code !== 'session_closed' || isStopped) throw error
      }
      renewal = renew()
      await renewal
      if (isStopped) return
      yield* buy(messages)
    },
    async stop() {
      isStopped = true
      // A session may be opening right now. Its deposit must come back too.
      await renewal.catch(() => undefined)
      if (!isFinished) await finish(buyer, received)
    },
  }
}

const OFFER_FIELDS = ['recipient', 'model', 'pricePer1kUnitsBase', 'openingFeeBase', 'chunkUnits', 'unitDefinition', 'minRefundWaitLedgers'] as const

/**
 * Refuses to deposit again when the gateway offers anything else than the person accepted.
 * Even a lower price counts, because the gateway refuses a buyer who signs its old terms.
 */
export function requireSameOffer(accepted: GatewayInfo, now: GatewayInfo): void {
  if (OFFER_FIELDS.some((field) => now[field] !== accepted[field])) {
    throw new GatewayError('offer_changed', 'The gateway changed its offer. Restart pnpm proxy to see the new one.')
  }
}
