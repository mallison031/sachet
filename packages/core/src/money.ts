const DECIMALS = 7

/** Writes base units as whole tokens, exactly. 16,000 becomes "0.0016". */
export function formatTokens(amountBase: bigint): string {
  const digits = amountBase.toString().padStart(DECIMALS + 1, '0')
  const whole = digits.slice(0, -DECIMALS)
  const fraction = digits.slice(-DECIMALS).replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : whole
}

/** Rough naira value for display. Uses floating point, so never bill with it. */
export function formatNaira(amountBase: bigint, nairaPerToken: string): string {
  const naira = Number(formatTokens(amountBase)) * Number(nairaPerToken)
  return `₦${naira.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
