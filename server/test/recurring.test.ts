import { describe, expect, it } from 'vitest'
import { bankTextKey, merchantKey, textKey } from '../src/domain/merchantKey.js'
import { CADENCE_BANDS, fitsCadence } from '../src/domain/cadenceBands.js'
import { detectRecurring, type PastTransaction } from '../src/domain/recurring.js'
import { currentAmount, stillRunning } from '../src/domain/recurringSeries.js'

/** No accounts with masks: names are only cleaned (see safeName.ts). */
const NO_MASKS: string[] = []

const TODAY = '2026-11-17'

/** One charge per date, with an optional amount per date. */
function charges(
  name: string,
  dates: string[],
  amountCents: number | number[],
  categoryId: string | null = null,
): PastTransaction[] {
  return dates.map((date, i) => ({
    date,
    merchantName: name,
    name: name.toUpperCase(),
    amountCents: Array.isArray(amountCents) ? amountCents[i]! : amountCents,
    categoryId,
  }))
}

describe('merchantKey', () => {
  it('drops store numbers, card digits and punctuation', () => {
    expect(merchantKey({ merchantName: null, name: 'NETFLIX.COM 8473 CA' })).toBe('netflix com ca')
    expect(merchantKey({ merchantName: null, name: 'Netflix.com #1192 CA' })).toBe('netflix com ca')
  })

  it('prefers the merchant name over the bank description', () => {
    expect(merchantKey({ merchantName: 'Spotify', name: 'SPOTIFY P1A2B3' })).toBe('spotify')
  })

  it('reduces any text the same way, as a bill pattern is read', () => {
    expect(textKey('  Netflix.com #1192 ')).toBe('netflix com')
    expect(textKey('1234')).toBe('')
  })
})

describe('bankTextKey', () => {
  it('reads the merchant name and the description together, as a bill reading bank text does', () => {
    expect(bankTextKey({ merchantName: 'Spotify', name: 'SPOTIFY USA P1A2' })).toBe(
      'spotify spotify usa p a',
    )
    expect(bankTextKey({ merchantName: null, name: 'NETFLIX.COM 8473' })).toBe('netflix com')
  })
})

describe('fitsCadence', () => {
  it('takes the gaps detection allows for each cadence, slack included', () => {
    expect(fitsCadence(31, 'month')).toBe(true)
    expect(fitsCadence(27, 'month')).toBe(true)
    expect(fitsCadence(33, 'month')).toBe(true)
    expect(fitsCadence(26, 'month')).toBe(false)
    expect(fitsCadence(34, 'month')).toBe(false)
    expect(fitsCadence(7, 'week')).toBe(true)
    expect(fitsCadence(14, 'week')).toBe(false)
    expect(fitsCadence(14, 'biweek')).toBe(true)
    expect(fitsCadence(91, 'quarter')).toBe(true)
    expect(fitsCadence(365, 'year')).toBe(true)
  })

  it('fits nothing to a cadence detection never finds', () => {
    expect(fitsCadence(15, 'semimonth')).toBe(false)
  })
})

describe('stillRunning', () => {
  it('keeps each cadence through its grace days past the next date, and not a day more', () => {
    const next = '2026-11-01'
    const graces = CADENCE_BANDS.map((band) => {
      const lastDay = `2026-11-${String(1 + band.graceDays).padStart(2, '0')}`
      const dayAfter = `2026-11-${String(2 + band.graceDays).padStart(2, '0')}`
      expect(stillRunning(next, lastDay, band)).toBe(true)
      expect(stillRunning(next, dayAfter, band)).toBe(false)
      return [band.cadence, band.graceDays]
    })
    // The grace grows with the cadence.
    expect(graces).toEqual([
      ['week', 3],
      ['biweek', 4],
      ['month', 5],
      ['quarter', 10],
      ['year', 14],
    ])
  })

  it('counts a next date still ahead as running', () => {
    expect(stillRunning('2026-12-01', '2026-11-17', CADENCE_BANDS[0]!)).toBe(true)
  })
})

describe('detectRecurring', () => {
  it('finds a fixed monthly charge and reads it as a subscription', () => {
    const found = detectRecurring(
      charges('Netflix', ['2026-08-03', '2026-09-03', '2026-10-03', '2026-11-03'], 1549, 'fun'),
      TODAY,
      NO_MASKS,
    )
    expect(found).toEqual([
      {
        key: 'netflix',
        name: 'Netflix',
        direction: 'out',
        cadence: 'month',
        typicalAmountCents: 1549,
        amountVaries: false,
        count: 4,
        lastDate: '2026-11-03',
        nextDate: '2026-12-03',
        categoryId: 'fun',
        accountId: null,
        suggestedKind: 'subscription',
      },
    ])
  })

  it('reads a monthly charge whose amount changes as a bill', () => {
    const [power] = detectRecurring(
      charges('Xcel Energy', ['2026-08-20', '2026-09-19', '2026-10-21'], [8812, 10240, 7655]),
      TODAY,
      NO_MASKS,
    )
    expect(power).toMatchObject({
      cadence: 'month',
      amountVaries: true,
      typicalAmountCents: 8812,
      suggestedKind: 'bill',
      nextDate: '2026-11-21',
    })
  })

  it('goes by the bank’s category when it says bill or subscription', () => {
    const MONTHS = ['2026-08-16', '2026-09-16', '2026-10-16']
    const coded = (name: string, amounts: number | number[], primary: string, detailed: string) =>
      charges(name, MONTHS, amounts).map((tx) => ({
        ...tx,
        providerCategoryPrimary: primary,
        providerCategoryDetailed: detailed,
      }))
    const kinds = detectRecurring(
      [
        // A steady buy now, pay later payment is a loan: a bill.
        ...coded('Acme Pay Later', 12_717, 'LOAN_PAYMENTS', 'LOAN_PAYMENTS_BNPL'),
        // Streaming whose tax moves the total by cents is still a subscription.
        ...coded(
          'Acme Video',
          [2_018, 1_999, 2_018],
          'ENTERTAINMENT',
          'ENTERTAINMENT_TV_AND_MOVIES',
        ),
        // Only the main code known: a steady insurance premium is a bill.
        ...charges('Acme Insurance', MONTHS, 32_986).map((tx) => ({
          ...tx,
          providerCategoryPrimary: 'GENERAL_SERVICES_INSURANCE',
          providerCategoryDetailed: null,
        })),
        // A category that says neither leaves it to the amount.
        ...coded('Acme Lessons', 2_499, 'GENERAL_SERVICES', 'GENERAL_SERVICES_EDUCATION'),
      ],
      TODAY,
      NO_MASKS,
    ).map((series) => [series.name, series.suggestedKind])
    expect(Object.fromEntries(kinds)).toEqual({
      'Acme Pay Later': 'bill',
      'Acme Video': 'subscription',
      'Acme Insurance': 'bill',
      'Acme Lessons': 'subscription',
    })
  })

  it('never reads money coming in as a subscription', () => {
    const [pay] = detectRecurring(
      charges('Acme Payroll', ['2026-08-16', '2026-09-16', '2026-10-16'], -300_000),
      TODAY,
      NO_MASKS,
    )
    expect(pay).toMatchObject({ direction: 'in', suggestedKind: 'bill' })
  })

  it('takes a new price once it has held three times in a row, not a median across the change', () => {
    const dates = ['2026-04-20', '2026-05-20', '2026-06-20', '2026-07-14', '2026-08-13']
    const [loan] = detectRecurring(
      charges(
        'Car Loan',
        [...dates, '2026-09-12', '2026-10-14', '2026-11-12'],
        [65286, 65286, 65286, 42565, 42565, 42565, 42565, 42565],
      ),
      TODAY,
      NO_MASKS,
    )
    expect(loan).toMatchObject({
      typicalAmountCents: 42565,
      amountVaries: true,
      suggestedKind: 'bill',
      // Between the 12th and the 14th of late, so the 13th.
      nextDate: '2026-12-13',
    })
  })

  it('files a bill under the account its latest payments came from', () => {
    const dates = ['2026-06-14', '2026-07-14', '2026-08-13', '2026-09-12', '2026-10-14']
    const paid = charges('Car Loan', [...dates, '2026-11-12'], 42565).map((charge, i) => ({
      ...charge,
      // Paid from savings for most of its history, from checking since September.
      accountId: i < 3 ? 'savings' : 'checking',
    }))
    expect(detectRecurring(paid, TODAY, NO_MASKS)[0]!.accountId).toBe('checking')
  })

  it('keeps the usual price after a new one has shown only twice', () => {
    expect(currentAmount([9000, 9000, 9000, 9000, 12656, 12656])).toBe(9000)
    expect(currentAmount([9000, 9000, 12656, 12656, 12656])).toBe(12656)
    // Close enough to the newest counts as the same price.
    expect(currentAmount([5000, 5000, 7000, 7100, 7050])).toBe(7050)
    // Never changed: the median of them all.
    expect(currentAmount([1599, 1599, 1599])).toBe(1599)
    expect(currentAmount([1599])).toBe(1599)
  })

  it('finds biweekly paychecks as money in', () => {
    const pay = charges(
      'Acme Payroll',
      ['2026-09-25', '2026-10-09', '2026-10-23', '2026-11-06'],
      -250000,
    )
    expect(detectRecurring(pay, TODAY, NO_MASKS)).toMatchObject([
      { direction: 'in', cadence: 'biweek', typicalAmountCents: 250000, nextDate: '2026-11-20' },
    ])
  })

  it('finds weekly, quarterly and yearly series, but not a single charge', () => {
    const found = detectRecurring(
      [
        ...charges('Gym', ['2026-10-23', '2026-10-30', '2026-11-06', '2026-11-13'], 1500),
        ...charges('Car insurance', ['2026-02-15', '2026-05-15', '2026-08-15'], 31200),
        ...charges('Amazon Prime', ['2024-11-20', '2025-11-20'], 13900),
        ...charges('Domain renewal', ['2025-12-01'], 1800),
      ],
      TODAY,
      NO_MASKS,
    )
    // Soonest first: insurance was expected two days ago and has not posted yet.
    expect(found.map((s) => [s.name, s.cadence, s.nextDate])).toEqual([
      ['Car insurance', 'quarter', '2026-11-15'],
      ['Amazon Prime', 'year', '2026-11-20'],
      ['Gym', 'week', '2026-11-20'],
    ])
  })

  it('tolerates one skipped month among regular ones', () => {
    const dates = [
      '2026-04-05',
      '2026-05-05',
      '2026-06-05',
      '2026-08-05',
      '2026-09-05',
      '2026-10-05',
    ]
    expect(detectRecurring(charges('Hulu', dates, 1299), '2026-10-20', NO_MASKS)).toHaveLength(1)
  })

  it('ignores a series that has stopped', () => {
    const dates = ['2026-04-01', '2026-05-01', '2026-06-01', '2026-07-01']
    expect(detectRecurring(charges('Old gym', dates, 4000), TODAY, NO_MASKS)).toEqual([])
  })

  it('drops a monthly charge once it is more than five days past its next date', () => {
    const dates = ['2026-08-10', '2026-09-10', '2026-10-10']
    const series = (today: string) =>
      detectRecurring(charges('Code site', dates, 2900), today, NO_MASKS)
    expect(series('2026-11-15')).toHaveLength(1)
    expect(series('2026-11-16')).toEqual([])
  })

  it('finds a stopped series again once a new charge posts', () => {
    const dates = ['2026-08-10', '2026-09-10', '2026-10-10']
    expect(detectRecurring(charges('Records site', dates, 1999), TODAY, NO_MASKS)).toEqual([])
    const resumed = charges('Records site', [...dates, '2026-11-12'], 1999)
    expect(detectRecurring(resumed, TODAY, NO_MASKS)).toMatchObject([{ nextDate: '2026-12-10' }])
  })

  it('ignores spending that is frequent but not regular', () => {
    const dates = ['2026-10-01', '2026-10-04', '2026-10-15', '2026-10-17', '2026-11-09']
    expect(detectRecurring(charges('Coffee shop', dates, 550), TODAY, NO_MASKS)).toEqual([])
  })

  it('needs more than two charges for a monthly series', () => {
    expect(
      detectRecurring(charges('Trial', ['2026-10-01', '2026-11-01'], 999), TODAY, NO_MASKS),
    ).toEqual([])
  })

  it('counts two charges on one day as one, and keeps refunds out of the series', () => {
    const found = detectRecurring(
      [
        ...charges(
          'Phone',
          ['2026-08-12', '2026-09-12', '2026-09-12', '2026-10-12', '2026-11-12'],
          6000,
        ),
        ...charges('Phone', ['2026-09-14'], -6000),
      ],
      TODAY,
      NO_MASKS,
    )
    expect(found).toMatchObject([{ direction: 'out', count: 4 }])
  })

  it('skips charges with no usable name or no amount, and files by the usual category', () => {
    const found = detectRecurring(
      [
        ...charges('1234', ['2026-08-03', '2026-09-03', '2026-10-03'], 500),
        ...charges('Zero', ['2026-08-03', '2026-09-03', '2026-10-03'], 0),
        ...charges('Gas', ['2026-08-15', '2026-09-15'], 3000, 'auto'),
        ...charges('Gas', ['2026-10-15'], 3000, 'travel'),
      ],
      TODAY,
      NO_MASKS,
    )
    expect(found.map((s) => [s.name, s.categoryId])).toEqual([['Gas', 'auto']])
  })

  it('lists the soonest expected first', () => {
    const found = detectRecurring(
      [
        ...charges('Late', ['2026-08-28', '2026-09-28', '2026-10-28'], 1000),
        ...charges('Early', ['2026-08-20', '2026-09-20', '2026-10-20'], 1000),
      ],
      TODAY,
      NO_MASKS,
    )
    expect(found.map((s) => s.name)).toEqual(['Early', 'Late'])
  })
})
