import { Address, Keypair, Networks, StrKey, hash, nativeToScVal, xdr } from '@stellar/stellar-sdk'

const DOMAIN = 'chancmmt'

/** Builds the bytes a buyer signs to promise a cumulative amount on a testnet channel. */
export function commitmentBytes(channelId: string, cumulativeBase: bigint): Buffer {
  // The contract expects the keys in alphabetical order.
  const fields: [string, xdr.ScVal][] = [
    ['amount', nativeToScVal(cumulativeBase, { type: 'i128' })],
    ['channel', new Address(channelId).toScVal()],
    ['domain', xdr.ScVal.scvSymbol(DOMAIN)],
    ['network', xdr.ScVal.scvBytes(hash(Buffer.from(Networks.TESTNET)))],
  ]
  const entries = fields.map(([key, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val }))
  return Buffer.from(xdr.ScVal.scvMap(entries).toXdr())
}

/** Checks a voucher signature against the session's commitment public key. */
export function isVoucherSignatureValid(
  channelId: string,
  commitmentPubkey: string,
  voucher: { cumulativeBase: bigint; signatureHex: string },
): boolean {
  const key = Keypair.fromPublicKey(
    StrKey.encodeEd25519PublicKey(Buffer.from(commitmentPubkey, 'hex')),
  )
  try {
    return key.verify(
      commitmentBytes(channelId, voucher.cumulativeBase),
      Buffer.from(voucher.signatureHex, 'hex'),
    )
  } catch {
    return false
  }
}
