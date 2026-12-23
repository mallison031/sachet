import {
  Account,
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'

const RPC_URL = 'https://soroban-testnet.stellar.org'
const FRIENDBOT_URL = 'https://friendbot.stellar.org'
const TIMEOUT_SECONDS = 60
const POLL_ATTEMPTS = 60

/** Testnet RPC client. This module has no mainnet path. */
export const server = new rpc.Server(RPC_URL)

/** Contract address of testnet's native XLM token. */
export const NATIVE_TOKEN = Asset.native().contractId(Networks.TESTNET)

/** What the spike needs to deploy one channel. Amounts are in stroops. */
export interface ChannelParameters {
  wasmHash: Buffer
  funder: Keypair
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
  const key = xdr.LedgerKey.account(
    new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrAccountId() }),
  )
  const { entries } = await server.getLedgerEntries(key)
  if (entries.length === 0) await fund(address)
}

async function fund(address: string): Promise<void> {
  const response = await fetch(`${FRIENDBOT_URL}/?addr=${address}`)
  if (!response.ok) throw new Error(`Friendbot failed with status ${response.status}`)
}

/** Returns an account's XLM balance in stroops. */
export async function nativeBalance(address: string): Promise<bigint> {
  return BigInt((await server.getAccountEntry(address)).balance)
}

/** Simulates, signs and sends one operation, then waits for it to succeed. */
export async function submit(
  operation: xdr.Operation,
  signer: Keypair,
): Promise<rpc.Api.GetSuccessfulTransactionResponse & { hash: string }> {
  const account = await server.getAccount(signer.publicKey())
  const prepared = await server.prepareTransaction(buildTransaction(account, operation))
  prepared.sign(signer)
  const sent = await server.sendTransaction(prepared)
  if (sent.status !== 'PENDING') throw new Error(`Send failed: ${sent.status} ${sent.hash}`)
  const result = await server.pollTransaction(sent.hash, { attempts: POLL_ATTEMPTS })
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`Transaction ${sent.hash} ended as ${result.status}`)
  }
  return { ...result, hash: sent.hash }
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
): Promise<{ channel: string; openHash: string }> {
  const { funder, recipient, commitmentKey } = parameters
  const result = await submit(
    Operation.createCustomContract({
      address: new Address(funder.publicKey()),
      wasmHash: parameters.wasmHash,
      constructorArgs: [
        new Address(NATIVE_TOKEN).toScVal(),
        new Address(funder.publicKey()).toScVal(),
        xdr.ScVal.scvBytes(commitmentKey.rawPublicKey()),
        new Address(recipient).toScVal(),
        nativeToScVal(parameters.depositBase, { type: 'i128' }),
        nativeToScVal(parameters.refundWaitingLedgers, { type: 'u32' }),
      ],
    }),
    funder,
  )
  if (!result.returnValue) throw new Error('Deploy returned no contract address')
  return { channel: Address.fromScVal(result.returnValue).toString(), openHash: result.hash }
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
  throw new Error(`Ledger ${sequence} was not reached in time`)
}

function buildTransaction(account: Account, operation: xdr.Operation) {
  return new TransactionBuilder(account, { fee: '1000', networkPassphrase: Networks.TESTNET })
    .addOperation(operation)
    .setTimeout(TIMEOUT_SECONDS)
    .build()
}

/** Starts a close without the gateway. Returns the ledger from which the deposit can be taken back. */
export async function startRecovery(channel: string, funder: Keypair): Promise<number> {
  const result = await submit(channelCall(channel, 'close_start'), funder)
  const wait = await simulate(new Contract(channel).call('refund_waiting_period'))
  if (!rpc.Api.isSimulationSuccess(wait) || !wait.result) throw new Error('Could not read the wait')
  return result.ledger + Number(scValToNative(wait.result.retval))
}

/** Takes back everything left in a channel once the wait is over. */
export async function finishRecovery(channel: string, funder: Keypair): Promise<string> {
  return (await submit(channelCall(channel, 'refund'), funder)).hash
}
