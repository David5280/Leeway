import { describe, expect, it } from 'vitest'
import {
  MAX_MONTHS,
  payoffMonth,
  planPayoff,
  startingMinimums,
  type Debt,
} from '../src/domain/payoff.js'

// Expected figures were worked out separately with a plain month-by-month loop.
// Two loans: each payment stays the same every month.
const carLoan: Debt = {
  id: 'a',
  name: 'Car loan',
  type: 'loan',
  balanceCents: 200000,
  aprBps: 2499,
  minimumCents: 6000,
}
const loan: Debt = {
  id: 'b',
  name: 'Personal loan',
  type: 'loan',
  balanceCents: 50000,
  aprBps: 999,
  minimumCents: 2500,
}

describe('planPayoff', () => {
  it('pays one debt off with its minimum, counting interest each month', () => {
    const plan = planPayoff(
      [
        {
          id: 'x',
          name: 'Loan',
          type: 'loan',
          balanceCents: 100000,
          aprBps: 1200,
          minimumCents: 10000,
        },
      ],
      0,
      'avalanche',
    )
    expect(plan).toMatchObject({ months: 11, totalInterestCents: 5898, monthlyPaymentCents: 10000 })
  })

  it('sends extra money to the highest rate first with avalanche', () => {
    const plan = planPayoff([loan, carLoan], 10000, 'avalanche')
    expect(plan.monthlyPaymentCents).toBe(18500)
    expect(plan.months).toBe(16)
    expect(plan.totalInterestCents).toBe(38552)
    expect(plan.debts).toEqual([
      { id: 'a', name: 'Car loan', months: 15, interestCents: 34107 },
      { id: 'b', name: 'Personal loan', months: 16, interestCents: 4445 },
    ])
  })

  it('records what is owed in all, from the start to the month the last debt clears', () => {
    const plan = planPayoff([loan, carLoan], 10000, 'avalanche')
    expect(plan.owedByMonth).toHaveLength(plan.months! + 1)
    expect(plan.owedByMonth[0]).toBe(250000)
    expect(plan.owedByMonth.at(-1)).toBe(0)
    // Each month pays more than its interest, so what is owed only falls.
    plan.owedByMonth.slice(1).forEach((owed, month) => {
      expect(owed).toBeLessThan(plan.owedByMonth[month]!)
    })
  })

  it('clears the smallest balance first with snowball, at a higher interest cost', () => {
    const plan = planPayoff([carLoan, loan], 10000, 'snowball')
    expect(plan.debts.map((d) => [d.id, d.months])).toEqual([
      ['b', 5],
      ['a', 16],
    ])
    expect(plan.totalInterestCents).toBe(44484)
    expect(plan.totalInterestCents).toBeGreaterThan(
      planPayoff([carLoan, loan], 10000, 'avalanche').totalInterestCents,
    )
  })

  it('pays only minimums, with nothing rolling over, for the baseline', () => {
    const baseline = planPayoff([carLoan, loan], 10000, 'minimums')
    const avalanche = planPayoff([carLoan, loan], 10000, 'avalanche')
    expect(baseline.monthlyPaymentCents).toBe(8500)
    expect(baseline.months!).toBeGreaterThan(avalanche.months!)
    expect(baseline.totalInterestCents).toBeGreaterThan(avalanche.totalInterestCents)
  })

  it('reports a debt that never clears when the payment does not beat the interest', () => {
    const stuck = { ...carLoan, minimumCents: 3000 }
    const plan = planPayoff([stuck], 0, 'avalanche')
    expect(plan.months).toBeNull()
    expect(plan.debts[0]!.months).toBeNull()
    // Interest keeps piling up for the whole limit.
    expect(plan.totalInterestCents).toBeGreaterThan(stuck.balanceCents * 10)
    expect(MAX_MONTHS).toBe(600)
  })

  it('lists a debt that never clears after the ones that do', () => {
    const stuck = { ...carLoan, id: 'stuck', minimumCents: 3000 }
    const plan = planPayoff([stuck, loan], 0, 'minimums')
    expect(plan.debts.map((d) => [d.id, d.months === null])).toEqual([
      ['b', false],
      ['stuck', true],
    ])
  })

  it('uses the usual card formula when a minimum is unknown', () => {
    const unknown = { ...carLoan, type: 'credit' as const, minimumCents: null }
    // 1% of $2,041.65 (balance plus a month of interest) is $20.42, plus $41.65 interest.
    expect(startingMinimums([unknown])).toBe(6207)
    // A small balance pays the $25 floor, and never more than is owed.
    expect(startingMinimums([{ ...unknown, balanceCents: 1000, aprBps: 0 }])).toBe(1000)
    expect(startingMinimums([{ ...unknown, balanceCents: 5000, aprBps: 0 }])).toBe(2500)
    expect(planPayoff([unknown], 0, 'avalanche').months).not.toBeNull()
  })

  it("pays a card's stated minimum this month, then the usual formula as its balance changes", () => {
    // $6,958.12 at 28.24% gathers $163.75 interest a month, more than the $137 minimum.
    const owing: Debt = {
      id: 'c',
      name: 'Travel card',
      type: 'credit',
      balanceCents: 695812,
      aprBps: 2824,
      minimumCents: 13700,
    }
    expect(startingMinimums([owing])).toBe(13700)
    const plan = planPayoff([owing], 0, 'minimums')
    expect(plan.monthlyPaymentCents).toBe(13700)
    // Held at $137 the card would never clear; at 1% plus interest it does, slowly.
    expect(plan).toMatchObject({ months: 271, totalInterestCents: 1506395 })
    // As a loan, the same $137 never beats the interest.
    expect(planPayoff([{ ...owing, type: 'loan' }], 0, 'minimums').months).toBeNull()
  })

  it('takes an extra that changes month to month, as one the same each month', () => {
    const steady = planPayoff([carLoan, loan], 10000, 'avalanche')
    expect(planPayoff([carLoan, loan], () => 10000, 'avalanche')).toEqual(steady)
    // Nothing extra for the first six months clears the debts later and costs more.
    const later = planPayoff([carLoan, loan], (month) => (month <= 6 ? 0 : 10000), 'avalanche')
    expect(later.monthlyPaymentCents).toBe(startingMinimums([carLoan, loan]))
    expect(later.months!).toBeGreaterThan(steady.months!)
    expect(later.totalInterestCents).toBeGreaterThan(steady.totalInterestCents)
    // A negative extra counts as none.
    expect(planPayoff([carLoan, loan], -500, 'avalanche').monthlyPaymentCents).toBe(
      startingMinimums([carLoan, loan]),
    )
  })

  it('has nothing to plan without debts', () => {
    expect(planPayoff([], 5000, 'avalanche')).toEqual({
      strategy: 'avalanche',
      monthlyPaymentCents: 5000,
      months: 0,
      totalInterestCents: 0,
      debts: [],
      owedByMonth: [0],
      owedOnEach: new Map(),
    })
  })

  it('follows each debt on its own, which add up to what is owed in all', () => {
    const { owedOnEach, owedByMonth, debts } = planPayoff([carLoan, loan], 5_000, 'avalanche')
    const each = [...owedOnEach.values()]
    expect(each.map((path) => path.length)).toEqual([owedByMonth.length, owedByMonth.length])
    expect(owedByMonth.map((_, month) => each[0]![month]! + each[1]![month]!)).toEqual(owedByMonth)
    for (const { id, months } of debts) expect(owedOnEach.get(id)!.indexOf(0)).toBe(months)
  })
})

describe('payoffMonth', () => {
  it('names the month a plan finishes in by its first day', () => {
    expect(payoffMonth('2026-12-09', 16)).toBe('2028-04-01')
    expect(payoffMonth('2026-01-31', 1)).toBe('2026-02-01')
  })

  it('is null for a plan that never finishes', () => {
    expect(payoffMonth('2026-12-09', null)).toBeNull()
  })
})
