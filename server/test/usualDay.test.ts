import { describe, expect, it } from 'vitest'
import { nextUsual, usuallyOff } from '../src/domain/usualDay.js'

describe('nextUsual', () => {
  it('keeps to the usual day after one payment that came late', () => {
    const paid = ['2026-07-09', '2026-08-10', '2026-09-09', '2026-10-09', '2026-11-14']
    expect(nextUsual(paid, 'month')).toBe('2026-12-09')
  })

  it('keeps to it across the end of a month, whichever side the last fell on', () => {
    const early = ['2026-08-02', '2026-09-02', '2026-10-02', '2026-10-30']
    expect(nextUsual(early, 'month')).toBe('2026-12-02')
    const shortMonth = ['2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28']
    expect(nextUsual(shortMonth, 'month')).toBe('2027-03-31')
  })

  it('follows a day that has really moved once three have come on it', () => {
    const moved = ['2026-06-05', '2026-07-05', '2026-08-20', '2026-09-20', '2026-10-20']
    expect(nextUsual(moved, 'month')).toBe('2026-11-20')
  })

  it('keeps a payday that a holiday moved a day', () => {
    const paid = ['2026-10-16', '2026-10-30', '2026-11-13', '2026-11-27', '2026-12-10']
    expect(nextUsual(paid, 'biweek')).toBe('2026-12-25')
  })

  it('goes by the last one while there are too few to tell', () => {
    expect(nextUsual(['2026-08-09', '2026-09-09', '2026-10-14'], 'month')).toBe('2026-11-14')
  })
})

describe('usuallyOff', () => {
  const paid = ['2026-08-10', '2026-09-09', '2026-10-09', '2026-11-14', '2026-12-09']

  it('says how far from its due date something is usually paid, one odd day aside', () => {
    expect(usuallyOff(paid, '2026-12-14', 'month')).toBe(-5)
    expect(usuallyOff(paid, '2026-12-05', 'month')).toBe(4)
  })

  it('says nothing when it is paid about then, now and then, or too seldom to tell', () => {
    expect(usuallyOff(paid, '2026-12-08', 'month')).toBeNull()
    const wandering = ['2026-08-02', '2026-09-09', '2026-10-20', '2026-11-14']
    expect(usuallyOff(wandering, '2026-12-28', 'month')).toBeNull()
    expect(usuallyOff(paid.slice(0, 3), '2026-12-14', 'month')).toBeNull()
  })
})
