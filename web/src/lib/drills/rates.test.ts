// The drill-down behind the savings rate: the usual month, saved a month out
// of pay a month as the math, and each month.

import { describe, expect, it } from 'vitest'
import { mathSentence } from '../drill'
import { formatMoney } from '../money'
import type { MonthRate } from '../rates'
import { savingsRateDrill } from './rates'

const money = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' })
const label = (iso: string) => iso.slice(0, 7)

const rate = (start: string, percent: number | null, current = false): MonthRate => ({
  start,
  current,
  percent,
  savedCents: percent === null ? 0 : percent * 4000,
  payCents: percent === null ? 0 : 400000,
})

/** A usual month saving `saved` out of `pay` a month, as the server gives it. */
const usual = (percent: number, saved: number, pay: number) => ({
  percent,
  savedMonthlyCents: saved,
  payMonthlyCents: pay,
})

/** The drill for these months, with the usual month as the server gives it. */
const drillOf = (
  months: MonthRate[],
  usualMonth: ReturnType<typeof usual> | null,
  targetPercent: number | null = null,
) =>
  savingsRateDrill(
    { months, usual: usualMonth, targetPercent, note: 'Counts transfers.', payEstimated: false },
    label,
    money,
  )

describe('savingsRateDrill', () => {
  it('answers with the usual month, saved out of pay, and lists each month', () => {
    const drill = drillOf(
      [
        rate('2026-08-01', 9),
        rate('2026-09-01', null),
        rate('2026-10-01', 20),
        rate('2026-11-01', 5, true),
      ],
      usual(15, 60_000, 400_000),
      15,
    )
    expect(drill.subtitle).toBe('A usual month: what you save a month out of your pay a month')
    expect(drill.figure).toEqual({ text: '15%' })
    expect(mathSentence(drill.math, money)).toBe(
      'Usual month 15% = Saved a month $600 divided by Pay a month $4,000',
    )
    // The figure is the result of the math, so the two always agree.
    expect(drill.math.result.value).toEqual(drill.figure)
    expect(drill.math.note).toBe('Counts transfers.')
    expect(drill.items!.rows.map((row) => [row.label, row.detail, row.value])).toEqual([
      ['2026-11, so far', '$200 of $4,000', { text: '5%', tone: undefined }],
      ['2026-10', '$800 of $4,000', { text: '20%', tone: 'in' }],
      ['2026-09', 'No pay seen', { text: 'Not known', tone: undefined }],
      ['2026-08', '$360 of $4,000', { text: '9%', tone: undefined }],
    ])
    expect(drill.more).toEqual({ to: '/wealth/retirement', label: 'Add money taken from pay' })
  })

  it('says what is missing before pay and saving are both known, leaving months to the list', () => {
    const running = drillOf([rate('2026-11-01', 5, true)], null)
    expect(running.subtitle).toBe('Shows once both pay and saving do')
    expect(running.figure).toEqual({ text: 'Not known yet' })
    expect(mathSentence(running.math, money)).toBe(
      'Usual month Not known yet = Saved out of pay Not known yet',
    )
    expect(running.items!.rows[0]!.value).toEqual({ text: '5%', tone: undefined })
  })
})
