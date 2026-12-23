import { describe, expect, it } from 'vitest'
import { checkVoucherAmount, chunkPrice, splitDeposit } from './pricing.js'

describe('chunkPrice', () => {
  it.each([
    [0, 1500n, 0n],
    [1, 1500n, 2n],
    [1, 1n, 1n],
    [16, 625_000n, 10_000n],
    [1000, 1500n, 1500n],
    [1001, 1500n, 1502n],
    [16, 0n, 0n],
  ])('prices %i units at %s per 1k as %s', (units, price, expected) => {
    expect(chunkPrice(units, price)).toBe(expected)
  })

  it('stays exact past the safe integer range', () => {
    expect(chunkPrice(1000, 2n ** 80n + 1n)).toBe(2n ** 80n + 1n)
  })

  it('rejects fractional and negative input', () => {
    expect(() => chunkPrice(1.5, 1n)).toThrow(RangeError)
    expect(() => chunkPrice(-1, 1n)).toThrow(RangeError)
    expect(() => chunkPrice(1, -1n)).toThrow(RangeError)
  })

  it('does not drift over 200 chunks', () => {
    let total = 0n
    for (let index = 0; index < 200; index++) total += chunkPrice(16, 1501n)
    expect(total).toBe(200n * 25n)
  })
})

describe('checkVoucherAmount', () => {
  it('accepts only the exact total', () => {
    expect(checkVoucherAmount(150n, 100n, 50n)).toEqual({ ok: true })
    expect(checkVoucherAmount(149n, 100n, 50n)).toMatchObject({ code: 'too_low' })
    expect(checkVoucherAmount(100n, 100n, 50n)).toMatchObject({ code: 'replayed' })
    expect(checkVoucherAmount(151n, 100n, 50n)).toMatchObject({ code: 'too_high' })
  })
})

describe('splitDeposit', () => {
  it('refunds what was not paid and refuses overspending', () => {
    expect(splitDeposit(100n, 30n)).toEqual({ paidBase: 30n, refundedBase: 70n })
    expect(splitDeposit(100n, 100n).refundedBase).toBe(0n)
    expect(() => splitDeposit(100n, 101n)).toThrow(RangeError)
  })
})
