import { MAX_CHUNK_UNITS } from '@sachet/core'
import { Asset, Networks, StrKey } from '@stellar/stellar-sdk'
import { z } from 'zod'

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

const whole = (fallback: number) => z.coerce.number().int().positive().default(fallback)
const base = (fallback: bigint) =>
  z
    .string()
    .regex(/^[1-9]\d*$/, 'must be a positive whole number of base units')
    .transform(BigInt)
    .default(fallback)

const schema = z
  .object({
    STELLAR_NETWORK: z.literal('testnet').default('testnet'),
    STELLAR_RPC_URL: z.url().default('https://soroban-testnet.stellar.org'),
    GATEWAY_SIGNER_SECRET: z
      .string()
      .refine((value) => StrKey.isValidEd25519SecretSeed(value), 'must be a Stellar secret key'),
    MPP_SECRET_KEY: z.string().min(32),
    CHANNEL_ASSET: z
      .string()
      .refine((value) => StrKey.isValidContract(value), 'must be a C... address')
      .default(Asset.native().contractId(Networks.TESTNET)),
    UPSTREAM_BASE_URL: z.url().default('http://localhost:11434/v1'),
    UPSTREAM_API_KEY: z.string().optional(),
    UPSTREAM_MODEL: z.string().min(1),
    UPSTREAM_TIMEOUT_MS: whole(60_000),
    // Only for models that think before they answer. Others may refuse it.
    UPSTREAM_REASONING_EFFORT: z.enum(['low', 'medium', 'high']).optional(),
    // For each UTC day.
    HOSTED_UNIT_CAP: z.coerce.number().int().positive().optional(),
    QUESTIONS_PER_VISITOR_PER_DAY: z.coerce.number().int().positive().optional(),
    // A unit is one character of the answer.
    PRICE_PER_1K_UNITS_BASE: base(25_000n),
    OPENING_FEE_BASE: z
      .string()
      .regex(/^(0|[1-9]\d*)$/, 'must be a whole number of base units')
      .transform(BigInt)
      .default(25_000n),
    NGN_PER_TOKEN: z.string().regex(/^\d+(\.\d+)?$/).optional(),
    NGN_RATE_DATE: z.iso.date().optional(),
    // Buyers refuse to pay for more than this at once.
    CHUNK_UNITS: z.coerce.number().int().positive().max(MAX_CHUNK_UNITS).default(64),
    MAX_DEPOSIT_BASE: base(100_000_000n),
    MAX_SESSION_SPEND_BASE: base(50_000_000n),
    // Model tokens, not characters.
    MAX_UNITS_PER_REQUEST: whole(1024),
    MAX_PROMPT_CHARS: whole(8000),
    CHUNK_TIMEOUT_MS: whole(30_000),
    MIN_REFUND_WAIT_LEDGERS: whole(720),
    CLOSE_CHECK_MS: whole(15_000),
    IDLE_CLOSE_MS: whole(3_600_000),
    DATABASE_PATH: z.string().min(1).default('sachet.db'),
    PORT: whole(8787),
    // Which network address to listen on. The default is this computer only.
    LISTEN_HOST: z.string().min(1).default('127.0.0.1'),
    MAX_OPEN_SESSIONS: whole(200),
    WEB_DIR: z.string().min(1).optional(),
    TRUSTED_PROXIES: z.coerce.number().int().nonnegative().default(0),
  })
  .refine((env) => isLocal(env.UPSTREAM_BASE_URL) || env.HOSTED_UNIT_CAP !== undefined, {
    path: ['HOSTED_UNIT_CAP'],
    message: 'is required when the model is not on this machine',
  })

/** Gateway settings, read once at startup. */
export type Config = z.output<typeof schema>

/** Reads settings from the environment. Error messages name variables, never their values. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  // An empty line in .env means "not set".
  const given = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''))
  const result = schema.safeParse(given)
  if (result.success) return result.data
  const problems = result.error.issues.map(({ path, message }) => `  ${path.join('.')}: ${message}`)
  throw new Error(`Check your settings:\n${problems.join('\n')}`)
}

function isLocal(url: string): boolean {
  return modelHost(url) === null
}

/** The other company or computer that reads each question, or null when the model runs beside the gateway. */
export function modelHost(url: string): string | null {
  const { hostname } = new URL(url)
  return LOCAL_HOSTS.includes(hostname) ? null : hostname
}
