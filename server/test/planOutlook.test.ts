// How each card plan plays out over the months ahead (savings/planOutlook.ts):
// when the cards are paid off and what they cost in interest. Every name and
// amount is made up.

import { describe, expect, it } from 'vitest'
import type { SplitDebt } from '../src/domain/playbook/split.js'
import {
  cardOutlooks,
  CHART_MONTHS,
  chartMonths,
  extraWithCushion,
  type OutlookFacts,
} from '../src/domain/savings/planOutlook.js'
import { CARD, STORE_CARD } from './fixtures/split.js'

/** A car loan at 4%: paid on schedule by every plan, so left out. */
const LOW_RATE: SplitDebt = { ...CARD, accountId: 'car', name: 'Car loan', aprBps: 400 }

const FACTS: OutlookFacts = {
  debts: [CARD, STORE_CARD, LOW_RATE],
  freeMonthlyCents: 60_000,
  cushionShortCents: 100_000,
  cushionSharePercent: 50,
  payoffOrder: 'rate',
  today: '2026-12-03',
}

const byPlan = (facts: OutlookFacts) =>
  Object.fromEntries(cardOutlooks(facts).map((outlook) => [outlook.cardPlan, outlook]))

describe('extraWithCushion', () => {
  it('gives the cushion its share each month until it is full, then all to cards', () => {
    const extra = extraWithCushion(40_000, 50_000, 50)
    expect([1, 2, 3, 4].map(extra)).toEqual([20_000, 20_000, 30_000, 40_000])
  })

  it('sends everything to cards with no share or no cushion to fill', () => {
    expect(extraWithCushion(40_000, 50_000, 0)(1)).toBe(40_000)
    expect(extraWithCushion(40_000, 0, 50)(1)).toBe(40_000)
  })
})

describe('chartMonths', () => {
  it('runs until the slower paying plan is done, two years at least', () => {
    expect(chartMonths([3, 4])).toBe(CHART_MONTHS.least)
    expect(chartMonths([30, 41])).toBe(41)
  })

  it('stops at ten years, also for a plan that never finishes', () => {
    expect(chartMonths([200, 30])).toBe(CHART_MONTHS.most)
    expect(chartMonths([null, 30])).toBe(CHART_MONTHS.most)
  })
})

describe('cardOutlooks', () => {
  it('compares the three plans: paying more clears the cards sooner for less interest', () => {
    const plans = byPlan(FACTS)
    expect(cardOutlooks(FACTS).map((outlook) => outlook.cardPlan)).toEqual([
      'minimums',
      'statement',
      'split',
    ])
    const { minimums, statement, split: withSavings } = plans
    expect(statement!.months!).toBeLessThan(withSavings!.months!)
    expect(withSavings!.months!).toBeLessThan(minimums!.months!)
    expect(statement!.totalInterestCents).toBeLessThan(withSavings!.totalInterestCents)
    expect(withSavings!.totalInterestCents).toBeLessThan(minimums!.totalInterestCents)
    expect(minimums!.interestSavedCents).toBe(0)
    expect(withSavings!.interestSavedCents).toBe(
      minimums!.totalInterestCents - withSavings!.totalInterestCents,
    )
    // All the free money goes to cards in the first month of paying in full, half of what is above the minimums while the cushion fills.
    expect(statement!.firstMonthCents).toBe(60_000)
    expect(withSavings!.firstMonthCents).toBeLessThan(60_000)
  })

  it('draws every plan over the same months: the paying plans down to zero, minimums still owing', () => {
    const { minimums, statement, split } = byPlan(FACTS)
    const shown = chartMonths([statement!.months, split!.months])
    expect(minimums!.owedByMonth).toHaveLength(shown + 1)
    expect(minimums!.owedByMonth.at(-1)).toBeGreaterThan(0)
    for (const plan of [statement!, split!]) {
      expect(plan.owedByMonth).toHaveLength(plan.months! + 1)
      expect(plan.owedByMonth.at(-1)).toBe(0)
    }
    // Every plan starts from the same balances, the low-rate loan left out.
    expect(new Set([minimums, statement, split].map((plan) => plan!.owedByMonth[0]))).toEqual(
      new Set([CARD.paydownCents + STORE_CARD.paydownCents]),
    )
  })

  it('dates each card and the last one, leaving out low-rate debts', () => {
    const { statement } = byPlan(FACTS)
    expect(statement!.debts.map((debt) => debt.id)).toEqual([STORE_CARD.accountId, CARD.accountId])
    expect(statement!.debtFreeDate).toBe(statement!.debts[1]!.paidOffDate)
    expect(statement!.debts[0]!.paidOffDate! < statement!.debtFreeDate!).toBe(true)
    // The month, as the debt plans give it (payoffMonth), so the two never disagree.
    expect(statement!.debtFreeDate).toMatch(/^\d{4}-\d{2}-01$/)
  })

  it('clears the smallest balance first when the owner picks it', () => {
    const { statement } = byPlan({ ...FACTS, payoffOrder: 'balance' })
    expect(statement!.debts[0]!.id).toBe(STORE_CARD.accountId)
    const smaller = { ...CARD, paydownCents: 10_000 }
    const flipped = byPlan({ ...FACTS, debts: [smaller, STORE_CARD], payoffOrder: 'balance' })
    expect(flipped.statement!.debts[0]!.id).toBe(CARD.accountId)
  })

  it('never finishes when minimums alone cannot clear a balance in 50 years, and is clear with no cards', () => {
    const stuck = byPlan({
      ...FACTS,
      debts: [{ ...CARD, paydownCents: 1_000_000_000 }],
      freeMonthlyCents: 0,
    })
    expect(stuck.minimums).toMatchObject({ months: null, debtFreeDate: null })
    // A debt with no known rate, or nothing left to pay down, is left out too.
    const unknown = { ...STORE_CARD, aprBps: null }
    const paid = { ...CARD, paydownCents: 0 }
    const clear = byPlan({ ...FACTS, debts: [LOW_RATE, unknown, paid] })
    expect(clear.split).toMatchObject({ months: 0, totalInterestCents: 0, debts: [] })
  })
})
