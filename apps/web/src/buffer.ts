import { Buffer } from 'buffer'

// The Stellar SDK expects Node's Buffer. This must load before the SDK does.
globalThis.Buffer ??= Buffer
