// The level the savings rate chart reads against, and how each month is told.

import { describe, expect, it } from 'vitest'
import {
  fromFirstMonth,
  lastPaidMonth,
  notKnownYet,
  reachedTarget,
  rateLevel,
  whyNotKnown,
  type MonthRate,
} from './rates'

const rate = (start: string, percent: number | null, current = false): MonthRate => ({
  start,
  current,
  percent,
  savedCents: 0,
  payCents: 0,
})

describe('fromFirstMonth', () => {
  it('leaves off the months before any pay or saving was seen, but keeps later gaps', () => {
    const empty = rate('2026-08-01', null)
    const paid = { ...rate('2026-09-01', null), payCents: 100 }
    const gap = rate('2026-10-01', null)
    const now = rate('2026-11-01', null, true)
    expect(fromFirstMonth([empty, paid, gap, now])).toEqual([paid, gap, now])
    expect(fromFirstMonth([empty, now])).toEqual([now])
    expect(fromFirstMonth([])).toEqual([])
  })
})

/** A usual month saving $320 of $4,000. */
const EIGHT = { percent: 8, savedMonthlyCents: 32_000, payMonthlyCents: 400_000 }

describe('rateLevel', () => {
  const months = [rate('2026-10-01', 8)]

  it('reads against the owner’s own target when they set one', () => {
    expect(
      rateLevel({ months, usual: EIGHT, targetPercent: 15, note: '', payEstimated: false }),
    ).toEqual({
      percent: 15,
      label: 'Your target',
    })
    expect(reachedTarget(rate('2026-10-01', 15), 15)).toBe(true)
    expect(reachedTarget(rate('2026-10-01', 14), 15)).toBe(false)
  })

  it('reads against the usual month otherwise, and never judges one short', () => {
    expect(
      rateLevel({ months, usual: EIGHT, targetPercent: null, note: '', payEstimated: false }),
    ).toEqual({
      percent: 8,
      label: 'Usual',
    })
    expect(
      rateLevel({
        months: [],
        usual: null,
        targetPercent: null,
        note: '',
        payEstimated: false,
      }),
    ).toBeNull()
    expect(reachedTarget(rate('2026-10-01', 90), null)).toBe(false)
    expect(reachedTarget(rate('2026-10-01', null), 5)).toBe(false)
  })
})

describe('before a rate is known', () => {
  const money = (cents: number) => `$${cents / 100}`
  const paid = (start: string, current = false): MonthRate => ({
    ...rate(start, null, current),
    payCents: 400_000,
  })

  it('says a month with pay had no saving seen, and one without had no pay', () => {
    expect(whyNotKnown(paid('2026-10-01'), money)).toBe('$4000 of pay, no saving seen')
    expect(whyNotKnown(rate('2026-10-01', null), money)).toBe('No pay seen')
  })

  it('names what is missing: saving once a month of pay ended, otherwise the pay', () => {
    expect(notKnownYet([paid('2026-10-01')])).toBe('Pay shows, but no saving does yet')
    // Pay in the month still running is not a finished month of pay.
    expect(notKnownYet([rate('2026-10-01', null), paid('2026-11-01', true)])).toBe(
      'A rate shows once a month of pay ends',
    )
  })

  it('finds the newest finished month with pay', () => {
    const months = [
      paid('2026-09-01'),
      paid('2026-10-01'),
      rate('2026-11-01', null),
      paid('2026-12-01', true),
    ]
    expect(lastPaidMonth(months)?.start).toBe('2026-10-01')
    expect(lastPaidMonth([paid('2026-12-01', true)])).toBeNull()
  })
})
