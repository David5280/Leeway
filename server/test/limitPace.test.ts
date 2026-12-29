// How long a paycheck's spending money lasts at the usual pace, as pure
// arithmetic, and when that is worth a warning.

import { describe, expect, it } from 'vitest'
import {
  daysToGo,
  lessPerDayCents,
  limitWarning,
  runsOutOn,
  usualDayCents,
} from '../src/domain/limitPace.js'
import type { SpendingLimit } from '../src/domain/spendingLimit.js'
import { addDays } from '../src/lib/dates.js'

const START = '2026-11-01'
const FORMAT = {
  money: (cents: number) => `$${cents / 100}`,
  date: (day: string) => day.slice(5),
}

/** A ten day plan of $600 from Nov 1, `gone` of its days in, today among them. */
function plan(gone: number, spentCents: number, projectedCents: number) {
  const limitCents = 60_000
  return {
    by: 'plan',
    start: START,
    end: addDays(START, 9),
    days: 10,
    limitCents,
    spentCents,
    leftCents: limitCents - spentCents,
    projectedCents,
    cumulative: Array.from({ length: gone }, (_, i) => ({
      date: addDays(START, i),
      cents: spentCents,
    })),
  } satisfies Omit<SpendingLimit, 'parts'>
}

describe('the pace', () => {
  it('spreads what is still expected over the days after today, while there are any', () => {
    expect(usualDayCents(plan(4, 20_000, 80_000))).toBe(10_000)
    expect(usualDayCents(plan(10, 20_000, 20_000))).toBeNull()
    expect(usualDayCents(null)).toBeNull()
  })

  it('runs out on the first day the money left does not cover', () => {
    // $400 left on Nov 4 at $100 a day covers Nov 5 to 8.
    const short = plan(4, 20_000, 80_000)
    expect(runsOutOn(short)).toBe('2026-11-09')
    // $200 to save over today and the six days after it, to the next dollar.
    expect(daysToGo(short)).toBe(7)
    expect(lessPerDayCents(short)).toBe(2_900)
    // Nothing left today: tomorrow is not covered.
    expect(runsOutOn(plan(4, 60_000, 80_000))).toBe('2026-11-05')
  })

  it('has no such day while it lasts, once it is spent, or on the last day', () => {
    expect(runsOutOn(plan(4, 20_000, 60_000))).toBeNull()
    expect(lessPerDayCents(plan(4, 20_000, 50_000))).toBe(0)
    expect(runsOutOn(plan(4, 70_000, 90_000))).toBeNull()
    expect(runsOutOn(plan(10, 59_000, 61_000))).toBeNull()
  })
})

describe('the warning', () => {
  it('says when it runs out, and how much less a day makes it last', () => {
    expect(limitWarning(plan(4, 20_000, 80_000), FORMAT)).toEqual({
      level: 'short',
      message:
        "At the usual pace, this paycheck's spending money runs out around 11-09. About $29 a day less makes it last through 11-10.",
      pushBody: "This paycheck's spending money may run out before payday.",
    })
  })

  it('says how far past it is once it is spent, whatever the day', () => {
    expect(limitWarning(plan(1, 62_500, 62_500), FORMAT)).toEqual({
      level: 'past',
      message:
        "Spending is $25 past this paycheck's spending money. Anything more through 11-10 comes out of the next one.",
      pushBody: "This paycheck's spending money is spent.",
    })
  })

  it('waits for a few days to go by, and for more than a little', () => {
    expect(limitWarning(plan(1, 20_000, 80_000), FORMAT)).toBeNull()
    expect(limitWarning(plan(2, 20_000, 80_000), FORMAT)).not.toBeNull()
    expect(limitWarning(plan(4, 20_000, 65_999), FORMAT)).toBeNull()
    expect(limitWarning(plan(4, 20_000, 66_000), FORMAT)).not.toBeNull()
  })

  it('leaves the budgets to warn for themselves, and says nothing with no limit', () => {
    expect(limitWarning({ ...plan(4, 70_000, 80_000), by: 'budget' }, FORMAT)).toBeNull()
    expect(limitWarning(null, FORMAT)).toBeNull()
    const nothing = { ...plan(4, 0, 20_000), limitCents: 0, leftCents: 0 }
    expect(limitWarning(nothing, FORMAT)).toBeNull()
  })
})
