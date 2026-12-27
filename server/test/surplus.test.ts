// What a usual month leaves over (domain/surplus.ts): pay less what it takes
// to live on, a month at a time for the money in and out chart and in the
// budget period's terms to save, and nothing while there is no pay or too
// little history to go on.

import { describe, expect, it } from 'vitest'
import { settingsSchema } from '../src/domain/settings.js'
import { surplusPerPeriod, usualMonth } from '../src/domain/surplus.js'

const MONTHLY = settingsSchema.parse({})
const BIWEEKLY = settingsSchema.parse({
  period: { kind: 'paycheck', frequency: 'biweekly', anchorDate: '2026-11-13' },
})

/** A usual month on this pay, living on this much with $100 of card interest on top. */
const month = (incomeCents: number | null, totalCents: number, incomeEstimated = false) =>
  usualMonth({ incomeCents, incomeEstimated }, { totalCents, interestCents: 10_000 })

describe('usualMonth', () => {
  it('gives the pay, all that goes out and what is left, with whether the pay is an estimate', () => {
    expect(month(520_000, 380_000, true)).toEqual({
      ...{ payCents: 520_000, spentCents: 390_000, keptCents: 130_000, payEstimated: true },
    })
  })

  it('keeps below zero when spending outruns pay', () => {
    expect(month(300_000, 340_000)?.keptCents).toBe(-50_000)
  })

  it('is unknown with no employer paying or too little history', () => {
    expect(month(null, 1)).toBeNull()
    expect(usualMonth({ incomeCents: 1, incomeEstimated: false }, null)).toBeNull()
  })
})

describe('surplusPerPeriod', () => {
  it('is what the month leaves, a month at a time or a paycheck at a time', () => {
    expect(surplusPerPeriod(month(520_000, 380_000), MONTHLY)).toBe(130_000)
    // Twelve months of $1,300 over a year's 26.09 paychecks (365.25 days over 14): about $598 each.
    expect(surplusPerPeriod(month(520_000, 380_000), BIWEEKLY)).toBe(59_795)
  })

  it('goes below zero with the month, for the plan to read as nothing to spare', () => {
    expect(surplusPerPeriod(month(300_000, 340_000), MONTHLY)).toBe(-50_000)
  })

  it('is unknown when the month is', () => {
    expect(surplusPerPeriod(null, MONTHLY)).toBeNull()
  })
})
