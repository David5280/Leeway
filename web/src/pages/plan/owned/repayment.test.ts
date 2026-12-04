// A loan's repayment plan worked both ways (repayment.ts), from 4 Dec 2026,
// with the first payment in January.

import { describe, expect, it } from 'vitest'
import {
  lastPaymentMonth,
  MAX_MONTHS,
  paymentsToClear,
  paymentsUntil,
  paymentToClear,
} from './repayment'

const today = '2026-12-04'

describe('the months of a plan', () => {
  it('counts the payments from next month to the end month, both included', () => {
    expect(paymentsUntil(today, '2027-06-01')).toBe(6)
    expect(paymentsUntil(today, '2027-01-01')).toBe(1)
  })

  it('counts none for this month or one already past', () => {
    expect(paymentsUntil(today, '2026-12-01')).toBe(0)
    expect(paymentsUntil(today, '2026-06-01')).toBeLessThan(0)
  })

  it('names the month the last payment falls in', () => {
    expect(lastPaymentMonth(today, 6)).toBe('2027-06-01')
    expect(lastPaymentMonth(today, 13)).toBe('2028-01-01')
  })
})

describe('paymentToClear', () => {
  it('splits a loan with no rate evenly, rounding up to the cent', () => {
    expect(paymentToClear(300_000, null, 6)).toBe(50_000)
    expect(paymentToClear(300_001, 0, 6)).toBe(50_001)
  })

  it('gives the usual loan payment with a rate', () => {
    // $10,000 at 12% over a year: $888.49 a month.
    expect(paymentToClear(1_000_000, 12, 12)).toBe(88_849)
  })
})

describe('paymentsToClear', () => {
  it('counts the payments, a last smaller one included', () => {
    expect(paymentsToClear(300_000, null, 50_000)).toBe(6)
    expect(paymentsToClear(300_000, null, 49_999)).toBe(7)
  })

  it('agrees with paymentToClear both ways', () => {
    for (const [balance, apr, months] of [
      [1_000_000, 12, 12],
      [2_500_000, 6.5, 60],
      [77_753, null, 9],
    ] as const) {
      expect(paymentsToClear(balance, apr, paymentToClear(balance, apr, months))).toBe(months)
    }
  })

  it('never clears a loan whose payment does not cover the interest', () => {
    // 24% on $10,000 is $200 of interest a month.
    expect(paymentsToClear(1_000_000, 24, 20_000)).toBeNull()
    expect(paymentsToClear(1_000_000, 24, 10_000)).toBeNull()
  })

  it('reads a plan past 50 years as never clearing it', () => {
    expect(paymentsToClear(MAX_MONTHS * 100 + 100, null, 100)).toBeNull()
    expect(paymentsToClear(MAX_MONTHS * 100, null, 100)).toBe(MAX_MONTHS)
  })
})
