import { describe, expect, it } from 'vitest'
import { recentDays, recentOf } from '../src/domain/projection.js'
import { usualDaysOf } from '../src/domain/profile/income.js'
import type { PastTransaction } from '../src/domain/recurringSeries.js'
import {
  daysIn,
  latestUsualDays,
  oneOffsIn,
  outsideSeasons,
  seasonAt,
} from '../src/domain/usualSpending.js'
import { addDays } from '../src/lib/dates.js'

const buy = (date: string, amountCents: number, categoryId = 'shopping'): PastTransaction => ({
  date,
  amountCents,
  categoryId,
  name: 'ACME',
  merchantName: 'Acme',
})

/** A $20 purchase every three days, `count` of them, from `start`. */
const everyday = (start: string, count: number, categoryId = 'shopping') =>
  Array.from({ length: count }, (_, i) => buy(addDays(start, i * 3), 2_000, categoryId))

describe('seasonAt', () => {
  it.each([
    ['2026-11-19', null],
    ['2026-11-20', 'holidays'],
    ['2026-12-25', 'holidays'],
    ['2026-12-26', null],
    ['2027-07-04', null],
  ])('reads %s as %s', (day, name) => {
    expect(seasonAt(day)?.name ?? null).toBe(name)
  })
})

describe('outsideSeasons', () => {
  it('cuts the season out of a range, over one or more years', () => {
    expect(outsideSeasons({ start: '2025-12-01', end: '2027-01-10' })).toEqual([
      { start: '2025-12-26', end: '2026-11-20' },
      { start: '2026-12-26', end: '2027-01-10' },
    ])
  })

  it('leaves a range with no season whole, and nothing of one inside it', () => {
    const summer = { start: '2026-06-01', end: '2026-08-01' }
    expect(outsideSeasons(summer)).toEqual([summer])
    expect(outsideSeasons({ start: '2026-12-01', end: '2026-12-20' })).toEqual([])
  })
})

describe('latestUsualDays', () => {
  it('reaches back past the season for as many days', () => {
    const days = latestUsualDays('2027-01-05', 28, '2026-01-01')
    expect(days).toEqual([
      { start: '2026-11-02', end: '2026-11-20' },
      { start: '2026-12-26', end: '2027-01-05' },
    ])
    expect(daysIn(days)).toBe(28)
  })

  it('gives the days there are when the history is short, or starts later', () => {
    expect(daysIn(latestUsualDays('2027-01-05', 28, '2026-11-15'))).toBe(15)
    expect(latestUsualDays('2027-01-05', 28, '2027-02-01')).toEqual([])
  })
})

describe('oneOffsIn', () => {
  it('finds a purchase far bigger than others in its category', () => {
    const couch = buy('2026-10-10', 90_000)
    expect(oneOffsIn([...everyday('2026-09-01', 20), couch])).toEqual([couch])
  })

  it('leaves one that is big for its category but small for a plan', () => {
    expect(oneOffsIn([...everyday('2026-09-01', 20), buy('2026-10-10', 15_000)])).toEqual([])
  })

  it('takes big purchases that keep coming as how the category goes', () => {
    const big = ['2026-09-20', '2026-10-05', '2026-10-20', '2026-11-04'].map((d) => buy(d, 40_000))
    expect(oneOffsIn([...everyday('2026-09-01', 20), ...big])).toEqual([])
  })

  it('finds one again once the others are long past', () => {
    const big = ['2026-01-05', '2026-01-15', '2026-02-05'].map((date) => buy(date, 40_000))
    const now = buy('2026-10-20', 40_000)
    expect(oneOffsIn([...big, ...everyday('2026-09-01', 20), now])).toContain(now)
  })

  it('judges a category with few purchases by every other one', () => {
    const vet = buy('2026-10-10', 60_000, 'pets')
    expect(oneOffsIn([...everyday('2026-09-01', 20), vet])).toEqual([vet])
    // Alone, nothing says it is unusual.
    expect(oneOffsIn([vet])).toEqual([])
  })

  it('never takes a refund or pay for a purchase', () => {
    expect(oneOffsIn([...everyday('2026-09-01', 20), buy('2026-10-10', -90_000)])).toEqual([])
  })
})

describe('recentDays', () => {
  const FIRST = '2026-01-01'

  it('is the last four weeks, today included, away from a season and during one', () => {
    expect(recentDays('2026-10-28', FIRST)).toEqual([{ start: '2026-10-01', end: '2026-10-29' }])
    expect(recentDays('2026-12-10', FIRST)).toEqual([{ start: '2026-11-13', end: '2026-12-11' }])
  })

  it('skips a season once it is over', () => {
    expect(recentDays('2026-12-26', FIRST)).toEqual([
      { start: '2026-10-24', end: '2026-11-20' },
      { start: '2026-12-26', end: '2026-12-27' },
    ])
  })

  it('counts the season when the history holds little else', () => {
    expect(recentDays('2026-12-28', '2026-11-18')).toEqual([
      { start: '2026-12-01', end: '2026-12-29' },
    ])
  })
})

describe('recentOf without what is not usual', () => {
  const ranges = [
    { start: '2026-10-24', end: '2026-11-20' },
    { start: '2026-12-26', end: '2026-12-27' },
  ]
  const total = (amountCents: number, count: number) => ({
    categoryId: 'shopping',
    amountCents,
    count,
  })

  it('adds the ranges up, and takes out only the one-offs in them', () => {
    const oneOffs = [buy('2026-11-02', 90_000), buy('2026-12-10', 50_000)]
    const recent = recentOf([[total(120_000, 10)], [total(4_000, 1)]], [], oneOffs, ranges)
    expect(recent).toMatchObject({ days: 28, totals: [total(34_000, 10)] })
  })

  it('never turns spending into income when a split charge is taken out whole', () => {
    const recent = recentOf([[total(30_000, 3)], []], [], [buy('2026-11-02', 90_000)], ranges)
    expect(recent.totals).toEqual([total(0, 2)])
  })
})

describe('usualDaysOf', () => {
  it('leaves the season out of a typical month', () => {
    expect(usualDaysOf({ start: '2026-10-01', days: 100 }, '2027-01-09')).toEqual({
      start: '2026-10-01',
      days: 64,
      ranges: [
        { start: '2026-10-01', end: '2026-11-20' },
        { start: '2026-12-26', end: '2027-01-09' },
      ],
    })
  })

  it('goes by every day when too few are left, and by none without a window', () => {
    const window = { start: '2026-11-10', days: 50 }
    expect(usualDaysOf(window, '2026-12-30')).toEqual({
      ...window,
      ranges: [{ start: '2026-11-10', end: '2026-12-30' }],
    })
    expect(usualDaysOf(null, '2026-12-30')).toBeNull()
  })
})
