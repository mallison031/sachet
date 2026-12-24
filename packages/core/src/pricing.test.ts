import { describe, expect, it } from 'vitest'
import { checkVoucherAmount, chunkPrice, paymentPrice, splitDeposit } from './pricing.js'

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

describe('paymentPrice', () => {
  const prices = { pricePer1kUnitsBase: 1501n, openingFeeBase: 25_000n }

  it('adds the opening charge to the first payment only', () => {
    expect(paymentPrice(true, 16, prices)).toBe(25_025n)
    expect(paymentPrice(false, 16, prices)).toBe(25n)
  })

  it('treats a missing or zero charge as none', () => {
    expect(paymentPrice(true, 16, { pricePer1kUnitsBase: 1501n })).toBe(25n)
    expect(paymentPrice(true, 16, { ...prices, openingFeeBase: 0n })).toBe(25n)
    expect(() => paymentPrice(true, 16, { ...prices, openingFeeBase: -1n })).toThrow(RangeError)
  })

  it('does not drift over 200 payments', () => {
    let total = 0n
    for (let index = 0; index < 200; index++) total += paymentPrice(index === 0, 16, prices)
    expect(total).toBe(25_000n + 200n * 25n)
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
