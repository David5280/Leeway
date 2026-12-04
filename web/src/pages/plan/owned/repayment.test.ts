// A loan's repayment plan worked both ways (repayment.ts), from 4 Dec 2026,
// with the first payment in January.

import { describe, expect, it } from 'vitest'
import {
  firstInterest,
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

describe('firstInterest', () => {
  it('adds a month of the rate, rounded to the cent, and nothing with no rate', () => {
    // 24% on $10,000 is $200 a month.
    expect(firstInterest(1_000_000, 24)).toBe(20_000)
    expect(firstInterest(100_001, 6.5)).toBe(542)
    expect(firstInterest(1_000_000, null)).toBe(0)
  })
})

describe('paymentToClear', () => {
  it('splits a loan with no rate evenly, rounding up to the cent', () => {
    expect(paymentToClear(300_000, null, 6)).toEqual({ paymentCents: 50_000, payments: 6 })
    expect(paymentToClear(300_001, 0, 6)).toEqual({ paymentCents: 50_001, payments: 6 })
  })

  it('gives the usual loan payment with a rate', () => {
    // $10,000 at 12% over a year: $888.49 a month.
    expect(paymentToClear(1_000_000, 12, 12)).toEqual({ paymentCents: 88_849, payments: 12 })
  })

  it('raises the payment until the monthly rounding clears it in time', () => {
    // The formula's payment leaves a few cents for a 56th month here.
    const formula = Math.ceil((779_206 * 0.0638) / 12 / (1 - (1 + 0.0638 / 12) ** -55))
    expect(paymentsToClear(779_206, 6.38, formula)).toBe(56)
    const { paymentCents, payments } = paymentToClear(779_206, 6.38, 55)
    expect(paymentCents).toBeGreaterThan(formula)
    expect(payments).toBe(55)
    // A cent less needs the extra month.
    expect(paymentsToClear(779_206, 6.38, paymentCents - 1)).toBe(56)
  })

  it('says how many payments a rounded payment really takes, which can be fewer', () => {
    // $500 at 0.5% over 30 years: $1.50 a month, rounded up, ends a month early.
    expect(paymentToClear(50_000, 0.5, 360)).toEqual({ paymentCents: 150, payments: 359 })
    expect(paymentsToClear(50_000, 0.5, 150)).toBe(359)
  })

  it('clears every loan in the months asked, long ones included', () => {
    const loans = [
      [1_000_000, 12, 12],
      [2_500_000, 6.5, 60],
      [77_753, null, 9],
      [30_000_000, 7.25, 360],
      [500_000, 99.99, 600],
    ] as const
    for (const [balance, apr, months] of loans) {
      const { paymentCents, payments } = paymentToClear(balance, apr, months)
      expect(payments).toBeLessThanOrEqual(months)
      expect(paymentsToClear(balance, apr, paymentCents)).toBe(payments)
      expect(paymentsToClear(balance, apr, paymentCents - 1) ?? Infinity).toBeGreaterThan(months)
    }
  })
})

describe('paymentsToClear', () => {
  it('counts the payments, a last smaller one included', () => {
    expect(paymentsToClear(300_000, null, 50_000)).toBe(6)
    expect(paymentsToClear(300_000, null, 49_999)).toBe(7)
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
