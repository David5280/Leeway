// The words, bar widths and math of the one spending limit.

import { describe, expect, it } from 'vitest'
import { budgetFor, category } from '../test/fake'
import { budgetLimit, planLimit } from '../test/limit'
import { limitDrill, limitLandingDrill } from './drills/limit'
import {
  limitNote,
  limitPeriod,
  limitPlaces,
  limitSplit,
  passedOn,
  QUIET,
  standingWords,
} from './spendingLimit'

const money = (cents: number) => `$${Math.round(cents / 100)}`
const date = (iso: string) => iso

/** $900 spent of the $600 plan, `top` of it on shopping. */
const over = (top: number) =>
  planLimit([90_000], {
    parts: [
      { categoryId: 'shop', name: 'Shopping', color: '#3987E5', cents: top },
      { categoryId: null, name: 'Not sorted yet', color: null, cents: 90_000 - top },
    ],
  })

const ART = { categoryId: 'a', name: 'Art', color: '#3987E5' }
const BOOKS = { categoryId: 'b', name: 'Books', color: '#D9822B' }

describe('limitSplit', () => {
  it('draws every category in its own color against the larger of spent and the limit', () => {
    const { segments, limitPercent } = limitSplit(over(67_500))
    expect(segments.map(({ key, color }) => [key, color])).toEqual([
      ['shop', '#3987E5'],
      ['unsorted', QUIET],
    ])
    expect(segments[0]!.percent).toBeCloseTo(75)
    expect(segments[1]!.percent).toBeCloseTo(25)
    expect(limitPercent).toBeCloseTo(66.67)
  })

  it('leaves the rest of the bar empty while some of the limit is left', () => {
    const { segments, limitPercent } = limitSplit(planLimit([15_000]))
    expect(segments).toEqual([{ key: 'cat-food', color: '#2F9E6E', percent: 25 }])
    expect(limitPercent).toBe(100)
  })

  it('ends at what was spent when a refund elsewhere took some of it back', () => {
    const parts = [
      { ...ART, cents: 40_000 },
      { ...BOOKS, cents: -10_000 },
    ]
    const refunded = planLimit([30_000], { parts })
    expect(limitSplit(refunded).segments).toEqual([{ key: 'a', color: ART.color, percent: 50 }])
    // The list under it still says what came back, as the sheet does.
    expect(limitPlaces(refunded).map(({ name, cents }) => [name, cents])).toEqual([
      ['Art', 40_000],
      ['Books', -10_000],
    ])
  })

  it('draws nothing with nothing spent and no limit', () => {
    expect(limitSplit(planLimit([0], { limitCents: 0 }))).toEqual({ segments: [], limitPercent: 0 })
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
  /** This much spent over so many of the plan's 14 days. */
  const after = (days: number, cents: number) =>
    planLimit(Array.from({ length: days }, (_, day) => Math.round((cents * (day + 1)) / days)))

  it('says the pace fits when it ends inside, with what is left a day, today counted', () => {
    // $150 over 5 days, and $450 for the 10 left.
    const fits = { ...after(5, 15_000), projectedCents: 60_000 }
    expect(limitNote(fits, money)).toBe(
      'That leaves $45 a day for the 10 days left, and your recent pace fits.',
    )
    const last = { ...after(14, 59_000), projectedCents: 59_000 }
    expect(limitNote(last, money)).toMatch(/\$10 a day for the 1 day left/)
  })

  it('says how much less a day keeps it inside when the pace ends past it', () => {
    expect(limitNote({ ...after(5, 40_000), projectedCents: 80_000 }, money)).toBe(
      "At your recent pace you'd end $200 past it. About $20 a day less over the 10 days left keeps you inside.",
    )
  })

  it('says how long is still to go once the limit is passed, and when one category did it alone', () => {
    expect(limitNote(over(50_000), money)).toBe(
      'With 14 days to go, anything more comes out of your next paycheck.',
    )
    expect(limitNote(over(67_500), money)).toBe(
      'Shopping alone is past the whole plan. With 14 days to go, anything more comes out of your next paycheck.',
    )
    expect(limitNote({ ...over(67_500), by: 'budget' }, money)).toBe(
      'Shopping alone is past all your budgets. With 14 days to go, anything more takes you further over.',
    )
  })

  it('says nothing before anything is spent', () => {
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
