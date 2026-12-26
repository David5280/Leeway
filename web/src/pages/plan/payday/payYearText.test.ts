// The year ahead in words: which months bring a paycheck more than most, and
// what that paycheck can do. Every amount is made up.

import { describe, expect, it } from 'vitest'
import { fullerMonths } from '../../../../../server/src/domain/pay/payYear'
import { monthShort, payYearWords, type PayYear } from './payYearText'

const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`

/** A year with the given paychecks a month, from January 2027. */
function yearOf(counts: number[], usual = 2): PayYear {
  return {
    usual,
    paycheckCents: 210_000,
    months: counts.map((count, index) => {
      const month = `2027-${String(index + 1).padStart(2, '0')}`
      const paydays = Array.from({ length: count }, (_, day) => `${month}-1${day}`)
      return { month: `${month}-01`, paydays }
    }),
  }
}

describe('payYearWords', () => {
  it('names the three-paycheck months and what the extra paycheck can do', () => {
    const year = yearOf([2, 2, 2, 3, 2, 2, 2, 2, 2, 3, 2, 2])
    expect(fullerMonths(year).map((month) => month.month)).toEqual(['2027-04-01', '2027-10-01'])
    expect(payYearWords(year, money, 'en-US')).toBe(
      'April and October each bring a third paycheck, $2,100 more than most months. Monthly bills only need the usual 2, so it can all go to cards or saving.',
    )
  })

  it('says a fifth paycheck for weekly pay, and brings for one month', () => {
    expect(payYearWords(yearOf([4, 5, 4], 4), money, 'en-US')).toMatch(
      /^February brings a fifth paycheck, \$2,100 more than most months\. .* usual 4,/,
    )
  })

  it('says one more paycheck for any other count', () => {
    expect(payYearWords(yearOf([1, 2], 1), money, 'en-US')).toMatch(
      /^February brings one more paycheck/,
    )
  })

  it('says nothing when every month brings the usual', () => {
    expect(payYearWords(yearOf([2, 2, 2]), money, 'en-US')).toBeNull()
  })
})

describe('monthShort', () => {
  it('names a month short', () => {
    expect(monthShort('2027-04-01', 'en-US')).toBe('Apr')
  })
})
