// The words, bar widths and math of the one spending limit.

import { describe, expect, it } from 'vitest'
import { budgetFor, category } from '../test/fake'
import { budgetLimit, planLimit } from '../test/limit'
import { limitDrill, limitLandingDrill } from './drills/limit'
import { limitNote, limitPeriod, limitSplit, passedOn, standingWords } from './spendingLimit'

const money = (cents: number) => `$${Math.round(cents / 100)}`
const date = (iso: string) => iso

/** $900 spent of the $600 plan, `top` of it on shopping. */
const over = (top: number) =>
  planLimit([90_000], {
    parts: [
      { categoryId: 'shop', name: 'Shopping', cents: top },
      { categoryId: null, name: 'Not sorted yet', cents: 90_000 - top },
    ],
  })

describe('limitSplit', () => {
  it('draws everything else, then the top category, against the larger of spent and the limit', () => {
    const split = limitSplit(over(67_500))
    expect(split).toMatchObject({ top: { name: 'Shopping', cents: 67_500 }, restCents: 22_500 })
    expect(split.restPercent).toBeCloseTo(25)
    expect(split.topPercent).toBeCloseTo(75)
    expect(split.limitPercent).toBeCloseTo(66.67)
  })

  it('leaves the rest of the bar empty while some of the limit is left', () => {
    expect(limitSplit(planLimit([15_000]))).toMatchObject({ topPercent: 25, limitPercent: 100 })
  })

  it('never gives the top category more than was spent, as a refund elsewhere nets out', () => {
    const refunded = planLimit([5_000], { parts: [{ categoryId: 'a', name: 'Art', cents: 8_000 }] })
    expect(limitSplit(refunded)).toMatchObject({ top: { cents: 5_000 }, restCents: 0 })
  })

  it('names no top category when all there is came back as a refund', () => {
    const refunded = planLimit([0], { parts: [{ categoryId: 'a', name: 'Art', cents: -8_000 }] })
    expect(limitSplit(refunded).top).toBeNull()
  })

  it('draws nothing with nothing spent and no limit', () => {
    expect(limitSplit(planLimit([0], { limitCents: 0 }))).toEqual({
      top: null,
      restCents: 0,
      restPercent: 0,
      topPercent: 0,
      limitPercent: 0,
    })
  })
})

describe('standingWords', () => {
  it('says how far past, or how much is left and until when', () => {
    expect(standingWords(over(90_000), money, date)).toBe('$300 past it')
    expect(standingWords(planLimit([20_000]), money, date)).toBe('$400 left through 2026-11-26')
    expect(standingWords(planLimit([60_000]), money, date)).toBe('$0 left through 2026-11-26')
  })
})

describe('limitNote', () => {
  it('says when one category alone is past the limit', () => {
    expect(limitNote(over(67_500), money)).toBe(
      'Shopping alone is past the whole plan. Everything else came to $225.',
    )
    expect(limitNote({ ...over(67_500), by: 'budget' }, money)).toMatch(/past all your budgets/)
  })

  it('names where the most went, or nothing before anything is spent', () => {
    expect(limitNote(over(50_000), money)).toBe('The most went to Shopping: $500.')
    expect(limitNote(planLimit([4_000]), money)).toBe('All of it went to Groceries.')
    expect(limitNote(planLimit([0]), money)).toBeNull()
  })
})

describe('limitPeriod', () => {
  it('is the paycheck for a plan, or the budget period', () => {
    expect(limitPeriod('plan', 'month')).toBe('paycheck')
    expect(limitPeriod('budget', 'month')).toBe('month')
  })
})

describe('passedOn', () => {
  it('is the first day past the limit', () => {
    expect(passedOn(planLimit([20_000, 60_000, 60_100, 80_000]))).toBe('2026-11-15')
    expect(passedOn(planLimit([70_000, 80_000]))).toBe('2026-11-13')
  })

  it('is null while some is left, a refund that brought it back included', () => {
    expect(passedOn(planLimit([20_000, 60_000]))).toBeNull()
    expect(passedOn(planLimit([70_000, 50_000]))).toBeNull()
  })

  it('is the later day when spending ran past, came back and ran past again', () => {
    expect(passedOn(planLimit([70_000, 50_000, 65_000]))).toBe('2026-11-15')
  })
})

describe('the math sheets', () => {
  it('takes what was spent off the limit, each category listed', () => {
    const drill = limitDrill(over(67_500), 'Since Nov 13')
    expect(drill.math!.terms.map((term) => term.value)).toEqual([
      { cents: 60_000 },
      { cents: 90_000 },
    ])
    expect(drill.math!.result).toEqual({
      label: 'Past your plan',
      value: { cents: 30_000, tone: 'problem' },
    })
    expect(drill.items!.rows.map((row) => row.label)).toEqual(['Shopping', 'Not sorted yet'])
    expect(limitDrill(planLimit([20_000]), '').math!.result.label).toBe('Left')
  })

  it('adds the rest at your pace to what is spent, each budget listed', () => {
    const dining = category('Dining', { budgetCents: 20_000 })
    const budget = budgetFor([dining], [{ categoryId: dining.id, amountCents: 10_000 }])
    const limit = { ...budgetLimit(budget)!, projectedCents: 30_000 }
    const drill = limitLandingDrill(limit, budget, money)
    expect(drill.figure).toEqual({ cents: 30_000, tone: 'warn' })
    expect(drill.math!.terms.map((term) => term.value)).toEqual([
      { cents: 10_000 },
      { cents: 20_000 },
    ])
    expect(drill.items!.rows).toHaveLength(1)
  })
})
