// The drill-down behind the interest the cards charged: the year's total over
// its months is the average a month, with today's estimate kept to words.

import { describe, expect, it } from 'vitest'
import { mathSentence } from '../drill'
import { formatMoney } from '../money'
import { averageInterestCents, interestPaidDrill } from './interestPaid'

const money = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' })
const paid = {
  months: [
    { month: '2026-10-01', cents: 9_000 },
    { month: '2026-11-01', cents: 12_000 },
  ],
  totalCents: 21_000,
}

describe('interestPaidDrill', () => {
  it('divides what was charged by the months it covers', () => {
    const drill = interestPaidDrill(paid, 8_500, money)
    expect(mathSentence(drill.math, money)).toBe(
      'About a month $105 = Charged $210 divided by Months 2',
    )
    expect(drill.trend!.points).toEqual([
      { date: '2026-10-01', cents: 9_000 },
      { date: '2026-11-01', cents: 12_000 },
    ])
    expect(drill.math.note).toContain('the cards cost about $85 a month.')
  })

  it('says nothing of today when the cards cost no interest now', () => {
    expect(interestPaidDrill(paid, 0, money).math.note).not.toContain("today's balances")
  })

  it('has no average without a month to share it over', () => {
    expect(averageInterestCents({ months: [], totalCents: 0 })).toBe(0)
  })
})
