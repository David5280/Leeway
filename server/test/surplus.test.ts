// What a usual month leaves over (domain/surplus.ts): a typical month of pay
// less spending, a month at a time for the money in and out chart and in the
// budget period's terms to save, and nothing while there is no pay or too
// little history to go on.

import { describe, expect, it } from 'vitest'
import { settingsSchema } from '../src/domain/settings.js'
import { surplusPerPeriod, usualMonth } from '../src/domain/surplus.js'

const MONTHLY = settingsSchema.parse({})
const BIWEEKLY = settingsSchema.parse({
  period: { kind: 'paycheck', frequency: 'biweekly', anchorDate: '2026-11-13' },
})

describe('surplusPerPeriod', () => {
  it('is pay less spending, a month at a time or a paycheck at a time', () => {
    const month = { incomeCents: 520_000, incomeEstimated: false, spendingCents: 390_000 }
    expect(surplusPerPeriod(month, MONTHLY)).toBe(130_000)
    // Twelve months of $1,300 over a year's 26.09 paychecks (365.25 days over 14): about $598 each.
    expect(surplusPerPeriod(month, BIWEEKLY)).toBe(59_795)
  })

  it('goes below zero when spending outruns pay, for the plan to read as nothing to spare', () => {
    expect(
      surplusPerPeriod(
        { incomeCents: 300_000, incomeEstimated: false, spendingCents: 350_000 },
        MONTHLY,
      ),
    ).toBe(-50_000)
  })

  it('is unknown with no employer paying or too little history', () => {
    expect(
      surplusPerPeriod(
        { incomeCents: null, incomeEstimated: false, spendingCents: 390_000 },
        MONTHLY,
      ),
    ).toBeNull()
    expect(
      surplusPerPeriod(
        { incomeCents: 520_000, incomeEstimated: false, spendingCents: null },
        MONTHLY,
      ),
    ).toBeNull()
  })
})

describe('usualMonth', () => {
  it('gives the pay, the spending and what they leave, with whether the pay is an estimate', () => {
    expect(
      usualMonth({ incomeCents: 520_000, incomeEstimated: true, spendingCents: 390_000 }),
    ).toEqual({ payCents: 520_000, spentCents: 390_000, keptCents: 130_000, payEstimated: true })
  })

  it('keeps below zero when spending outruns pay', () => {
    const usual = usualMonth({
      incomeCents: 300_000,
      incomeEstimated: false,
      spendingCents: 350_000,
    })
    expect(usual?.keptCents).toBe(-50_000)
  })

  it('is unknown with no employer paying or too little history', () => {
    expect(usualMonth({ incomeCents: null, incomeEstimated: false, spendingCents: 1 })).toBeNull()
    expect(usualMonth({ incomeCents: 1, incomeEstimated: false, spendingCents: null })).toBeNull()
  })
})
