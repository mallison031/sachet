import { expect, it } from 'vitest'
import { isVoucherSignatureValid } from './commitment.js'

// Real values from the spike's closing transaction. See docs/EVIDENCE.md.
const channel = 'CCLLD3AZRX2U6QIQYSTF22WL7ZFAO2BU76KDYPTU6DVZHSNWWNO7K4BX'
const pubkey = '87eae2a4d9956b75627cd56cec1c79c0f2ec40aa0f69c17b703ea8d31d6c0e4b'
const signatureHex =
  'e38fb4294f5474e7889315896016143379e3abc18d25aa405a6bf858724e56a0ffe5a1b5574a9fc94136b1e7cb91f1e347049c14303722466664ee2e28d37401'

it('agrees with a signature the testnet contract accepted', () => {
  expect(isVoucherSignatureValid(channel, pubkey, { cumulativeBase: 250_000n, signatureHex })).toBe(true)
  expect(isVoucherSignatureValid(channel, pubkey, { cumulativeBase: 250_001n, signatureHex })).toBe(false)
})
