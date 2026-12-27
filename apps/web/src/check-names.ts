/** Everyday words for the bill checks. The terminal keeps the exact names. */
const PLAIN_NAMES: Record<string, string> = {
  'Chunks and vouchers are complete and in order': 'Every piece has its own payment, with none missing',
  'Chunk prices match the price list': 'Every price follows the price list',
  'The buyer signed this price list': 'The buyer agreed to this price list',
  'Vouchers match the running total': 'Each payment adds the right amount',
  'Voucher signatures are valid': 'The buyer approved every payment',
  'Seller signatures are valid': 'The seller signed every piece',
  'Totals add up': 'The totals add up',
  'Closing transaction matches the chain': 'The final payment matches Stellar’s public record',
}

/** Says a check in everyday words, or as it is when we have none for it. */
export function plainName(name: string): string {
  return PLAIN_NAMES[name] ?? name
}
