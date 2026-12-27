import type { CloseReader } from '@sachet/core'
import {
  Account,
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'
import { readCloseFromHorizon } from './horizon.js'

const RPC_URL = 'https://soroban-testnet.stellar.org'
const FRIENDBOT_URL = 'https://friendbot.stellar.org'
const TIMEOUT_SECONDS = 60
/** It usually answers within 10 seconds. Some networks never reach it at all. */
const FRIENDBOT_TIMEOUT_MS = 20_000
/** A person needs time to read and approve in their wallet. */
const WALLET_TIMEOUT_SECONDS = 300
const POLL_ATTEMPTS = 60

/** Testnet RPC client. This module has no mainnet path. */
export const server = new rpc.Server(RPC_URL)

/** Contract address of testnet's native XLM token. */
export const NATIVE_TOKEN = Asset.native().contractId(Networks.TESTNET)

/** Someone who can approve transactions without handing over a key, such as a wallet. */
export interface Signer {
  address: string
  /** Takes a transaction as XDR and returns the same one with a signature. */
  sign: (transactionXdr: string) => Promise<string>
}

/** What the spike needs to deploy one channel. Amounts are in stroops. */
export interface ChannelParameters {
  wasmHash: Buffer
  funder: Keypair | Signer
  recipient: string
  commitmentKey: Keypair
  depositBase: bigint
  refundWaitingLedgers: number
}

/** Throws unless the RPC server is on testnet. */
export async function assertTestnet(): Promise<void> {
  const { passphrase } = await server.getNetwork()
  if (passphrase !== Networks.TESTNET) throw new Error(`Not testnet: ${passphrase}`)
}

/** Creates a throwaway account funded by friendbot. Its key stays in memory. */
export async function createFundedAccount(): Promise<Keypair> {
  const keypair = Keypair.random()
  await fund(keypair.publicKey())
  return keypair
}

/** Funds an account from friendbot unless it already exists. */
export async function fundIfMissing(address: string): Promise<void> {
  if (!(await accountExists(address))) await fund(address)
}

/** Tells whether an account has been created on testnet. */
export async function accountExists(address: string): Promise<boolean> {
  const key = xdr.LedgerKey.account(
    new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrAccountId() }),
  )
  const { entries } = await server.getLedgerEntries(key)
  return entries.length > 0
}

async function fund(address: string): Promise<void> {
  const response = await fetch(`${FRIENDBOT_URL}/?addr=${address}`, { signal: AbortSignal.timeout(FRIENDBOT_TIMEOUT_MS) }).catch(() => null)
  if (!response) throw new Error('Stellar\'s free test money service is not answering on this network. Wait a minute, then try again, or use another connection.')
  if (!response.ok) {
    const reason = response.status === 429 ? 'has had too many requests' : 'is not working right now'
    throw new Error(`Stellar's free test money service ${reason}. Wait a minute, then try again. (Friendbot ${response.status})`)
  }
}

/**
 * Finds the account a channel pays, or null when Stellar does not know the channel.
 * A channel that is too old to read is looked up by its closing transaction, when that is known.
 */
export async function readSeller(
  { channelId, closedTx }: { channelId: string; closedTx?: string | undefined },
  readClose: CloseReader = readCloseFromHorizon,
): Promise<string | null> {
  const simulation = await simulate(new Contract(channelId).call('to'))
  if (rpc.Api.isSimulationSuccess(simulation) && simulation.result) return String(scValToNative(simulation.result.retval))
  const close = closedTx ? await readClose(closedTx) : null
  // The seller is paid first. The buyer's change leaves the same channel, so the amount has to match too.
  const payment = close?.successful && close.channelId === channelId ? close.transfers[0] : undefined
  return payment && payment.amountBase > 0n && payment.amountBase === close?.amountBase ? payment.to : null
}

/** Returns an account's XLM balance in stroops. */
export async function nativeBalance(address: string): Promise<bigint> {
  return BigInt((await server.getAccountEntry(address)).balance)
}

/**
 * Simulates, signs and sends one operation, then waits for it to succeed.
 * Refuses to send if the signer returns a different transaction.
 * `onSigned` runs before sending, so the caller can save what is about to happen.
 */
export async function submit(
  operation: xdr.Operation,
  signer: Keypair | Signer,
  onSigned: (transactionXdr: string) => void = () => undefined,
): Promise<rpc.Api.GetSuccessfulTransactionResponse & { hash: string }> {
  const isKey = signer instanceof Keypair
  const account = await server.getAccount(isKey ? signer.publicKey() : signer.address)
  const timeout = isKey ? TIMEOUT_SECONDS : WALLET_TIMEOUT_SECONDS
  const prepared = await server.prepareTransaction(buildTransaction(account, operation, timeout))
  let transaction = prepared
  if (isKey) prepared.sign(signer)
  else transaction = readSigned(await signer.sign(prepared.toXDR()), prepared)
  onSigned(transaction.toXDR())
  const sent = await server.sendTransaction(transaction)
  if (sent.status !== 'PENDING') {
    const what = sent.status === 'TRY_AGAIN_LATER' ? 'is busy' : 'did not accept this transaction'
    throw new Error(`Stellar ${what}. Wait a minute, then try again. (${sent.status} ${sent.hash})`)
  }
  const result = await server.pollTransaction(sent.hash, { attempts: POLL_ATTEMPTS })
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    const what = result.status === 'FAILED' ? 'turned this transaction down' : 'has not confirmed this transaction yet'
    throw new Error(`Stellar ${what}. Wait a minute, then try again. (${result.status} ${sent.hash})`)
  }
  return { ...result, hash: sent.hash }
}

function hashOf(transaction: Transaction): string {
  return Buffer.from(transaction.hash()).toString('hex')
}

/** Reads what a wallet returned, and refuses anything but the transaction it was given. */
function readSigned(signedXdr: string, expected: Transaction): Transaction {
  const signed = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET)
  if (!(signed instanceof Transaction) || hashOf(signed) !== hashOf(expected)) {
    throw new Error('Your wallet returned a different transaction, so nothing was sent.')
  }
  if (signed.signatures.length === 0) throw new Error('Your wallet did not sign, so nothing was sent.')
  return signed
}

/** Simulates an operation without sending it. */
export async function simulate(
  operation: xdr.Operation,
  source: string = StrKey.encodeEd25519PublicKey(Buffer.alloc(32)),
): Promise<rpc.Api.SimulateTransactionResponse> {
  return server.simulateTransaction(buildTransaction(new Account(source, '0'), operation))
}

/** Deploys a channel from its constructor, without a factory. */
export async function deployChannel(
  parameters: ChannelParameters,
  onSigned?: (transactionXdr: string) => void,
): Promise<{ channel: string; openHash: string }> {
  const { funder, recipient, commitmentKey } = parameters
  const from = new Address(funder instanceof Keypair ? funder.publicKey() : funder.address)
  const result = await submit(
    Operation.createCustomContract({
      address: from,
      wasmHash: parameters.wasmHash,
      constructorArgs: [
        new Address(NATIVE_TOKEN).toScVal(),
        from.toScVal(),
        xdr.ScVal.scvBytes(commitmentKey.rawPublicKey()),
        new Address(recipient).toScVal(),
        nativeToScVal(parameters.depositBase, { type: 'i128' }),
        nativeToScVal(parameters.refundWaitingLedgers, { type: 'u32' }),
      ],
    }),
    funder,
    onSigned,
  )
  if (!result.returnValue) throw new Error('Deploy returned no contract address')
  return { channel: Address.fromScVal(result.returnValue).toString(), openHash: result.hash }
}

/**
 * Finds out what happened to a signed deployment, for when the page closed before it was known.
 * Sends it again if it never arrived, which cannot deposit twice because it is the same transaction.
 * Returns null once it is certain that it can never go through.
 */
export async function finishDeployment(
  signedXdr: string,
  pauseMs = 2000,
): Promise<{ channel: string; openHash: string } | null> {
  const transaction = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET) as Transaction
  const openHash = hashOf(transaction)
  const expiresAt = Number(transaction.timeBounds?.maxTime)
  for (;;) {
    const found = await server.getTransaction(openHash)
    if (found.status === rpc.Api.GetTransactionStatus.FAILED) return null
    if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      if (!found.returnValue) throw new Error('Deploy returned no contract address')
      return { channel: Address.fromScVal(found.returnValue).toString(), openHash }
    }
    if (found.oldestLedgerCloseTime > expiresAt) {
      throw new Error(`Stellar's server no longer remembers this deposit. Look up transaction ${openHash}.`)
    }
    if (found.latestLedgerCloseTime > expiresAt) return null
    await server.sendTransaction(transaction)
    await new Promise((resolve) => setTimeout(resolve, pauseMs))
  }
}

/** Builds a call to a channel function that takes no arguments. */
export function channelCall(channel: string, name: 'close_start' | 'refund'): xdr.Operation {
  return new Contract(channel).call(name)
}

/** Waits until the network reaches a ledger. */
export async function waitForLedger(sequence: number): Promise<void> {
  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
    if ((await server.getLatestLedger()).sequence >= sequence) return
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  throw new Error(`Stellar is slower than usual. Wait a minute, then try again. (Ledger ${sequence})`)
}

function buildTransaction(account: Account, operation: xdr.Operation, timeoutSeconds = TIMEOUT_SECONDS) {
  return new TransactionBuilder(account, { fee: '1000', networkPassphrase: Networks.TESTNET })
    .addOperation(operation)
    .setTimeout(timeoutSeconds)
    .build()
}

/** Starts a close without the gateway. Returns the ledger from which the deposit can be taken back. */
export async function startRecovery(channel: string, funder: Keypair | Signer): Promise<number> {
  const result = await submit(channelCall(channel, 'close_start'), funder)
  const wait = await simulate(new Contract(channel).call('refund_waiting_period'))
  if (!rpc.Api.isSimulationSuccess(wait) || !wait.result) throw new Error('Could not read the wait')
  return result.ledger + Number(scValToNative(wait.result.retval))
}

/** Takes back everything left in a channel once the wait is over. */
export async function finishRecovery(channel: string, funder: Keypair | Signer): Promise<string> {
  return (await submit(channelCall(channel, 'refund'), funder)).hash
}
