// The year ahead by paychecks a month: pay every two weeks brings a third
// paycheck in two months a year, every week a fifth in four, and pay twice a
// month or monthly has no such months. The paydays are given here, stepped
// plainly; the one payday rule that gives them in the app is checked in
// payPaydayOracle.test.ts. Every amount is made up.

import { describe, expect, it } from 'vitest'
import { payYearOf } from '../src/domain/pay/payYear.js'
import { everyDays } from './fixtures/pay.js'

const TODAY = '2026-12-07'

/** The months bringing more paychecks than usual, by their first day. */
/**
 * Paydays every `step` days from `first`, handed over through `last` as
 * payday.ts would: New Year's Day, a Friday in 2027, is paid Dec 31.
 */
const stepped = (first: string, step: number) => (last: string) =>
  everyDays(first, step, 60)
    .map((day) => (day === '2027-01-01' ? '2026-12-31' : day))
    .filter((day) => day <= last)

const fuller = (year: ReturnType<typeof payYearOf>) =>
  year!.months.filter((month) => month.paydays.length > year!.usual).map((month) => month.month)

describe('payYearOf', () => {
  it('finds the two three-paycheck months in a year of pay every two weeks', () => {
    const year = payYearOf(
      { cadence: 'biweek', paycheckCents: 200_000 },
      TODAY,
      stepped('2026-12-11', 14),
    )!
    expect(year.usual).toBe(2)
    expect(year.paycheckCents).toBe(200_000)
    // The twelve whole months ahead, from next month.
    expect(year.months).toHaveLength(12)
    expect(year.months[0]).toEqual({ month: '2027-01-01', paydays: ['2027-01-08', '2027-01-22'] })
    expect(fuller(year)).toEqual(['2027-04-01', '2027-10-01'])
    expect(year.months[3]!.paydays).toEqual(['2027-04-02', '2027-04-16', '2027-04-30'])
  })

  it('finds the five-paycheck months of weekly pay', () => {
    const year = payYearOf(
      { cadence: 'week', paycheckCents: 100_000 },
      TODAY,
      stepped('2026-12-11', 7),
    )
    expect(year!.usual).toBe(4)
    expect(fuller(year)).toEqual(['2027-04-01', '2027-07-01', '2027-10-01', '2027-12-01'])
  })

  it('has no year for pay that lands the same number of times every month', () => {
    for (const cadence of ['semimonth', 'month'] as const) {
      expect(payYearOf({ cadence, paycheckCents: 1 }, TODAY, () => [])).toBeNull()
    }
  })
})
