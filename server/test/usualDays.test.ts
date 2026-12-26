import { describe, expect, it } from 'vitest'
import {
  SPENDING_LEAST_DAYS,
  SPENDING_MAX_DAYS,
  SPENDING_MIN_DAYS,
  usualDaysOf,
} from '../src/domain/profile/usualDays.js'
import { addDays } from '../src/lib/dates.js'

// A day with no holidays in the three months before it.
const TODAY = '2026-09-19'
const LONG_AGO = '2024-01-01'

describe('usualDaysOf', () => {
  it('runs from the current job, kept between eight weeks and three months', () => {
    // Eight weeks and about three months, pinned as days: a changed constant fails here.
    expect([SPENDING_MIN_DAYS, SPENDING_MAX_DAYS]).toEqual([56, 91])
    const since = (daysAgo: number) => usualDaysOf(TODAY, addDays(TODAY, -daysAgo), LONG_AGO)!
    // A job that started a week or 40 days ago still looks back eight weeks.
    expect(since(7)).toEqual({
      start: addDays(TODAY, -56),
      days: 56,
      ranges: [{ start: addDays(TODAY, -56), end: TODAY }],
    })
    expect(since(40).days).toBe(56)
    // One that started 70 days ago looks back to its first paycheck.
    expect(since(70)).toMatchObject({ start: addDays(TODAY, -70), days: 70 })
    // No job, or an old one, looks back three months.
    expect(since(400).days).toBe(SPENDING_MAX_DAYS)
    expect(usualDaysOf(TODAY, null, LONG_AGO)!.days).toBe(SPENDING_MAX_DAYS)
  })

  it('starts no earlier than the history, and needs four weeks of it', () => {
    const from = (daysAgo: number) => usualDaysOf(TODAY, null, addDays(TODAY, -daysAgo))
    expect(from(49)).toMatchObject({ start: addDays(TODAY, -49), days: 49 })
    expect(from(SPENDING_LEAST_DAYS)!.days).toBe(28)
    expect(from(27)).toBeNull()
    expect(usualDaysOf(TODAY, null, null)).toBeNull()
  })

  it('goes further back for every holiday week skipped, for a job that started before them', () => {
    // One day since Christmas and 49 up to the week before Thanksgiving: no gifts among them.
    expect(usualDaysOf('2026-12-27', '2026-11-13', LONG_AGO)).toEqual({
      start: '2026-09-26',
      days: 56,
      ranges: [
        { start: '2026-09-26', end: '2026-11-20' },
        { start: '2026-12-26', end: '2026-12-27' },
      ],
    })
    // In the middle of them, every day is from before.
    expect(usualDaysOf('2026-12-15', '2026-11-13', LONG_AGO)!.ranges).toEqual([
      { start: '2026-09-25', end: '2026-11-20' },
    ])
  })

  it('never counts days before the job as days on it', () => {
    // 100 days on the job, 36 of them holidays.
    expect(usualDaysOf('2027-01-09', '2026-10-01', LONG_AGO)).toMatchObject({
      start: '2026-10-01',
      days: 64,
    })
  })

  it('goes by every day of a history that is mostly holidays', () => {
    expect(usualDaysOf('2026-12-30', null, '2026-11-10')).toEqual({
      start: '2026-11-10',
      days: 50,
      ranges: [{ start: '2026-11-10', end: '2026-12-30' }],
    })
  })
})
