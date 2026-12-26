import { describe, expect, it } from 'vitest'
import { transaction } from '../../test/fake'
import {
  groupByDay,
  monthOf,
  monthPicked,
  parseRange,
  rangeDays,
  rangeLabel,
  rangeParam,
} from './filters'

describe('rangeDays', () => {
  const now = Date.UTC(2026, 10, 17, 18, 0)

  it('starts "this period" where the budget period starts', () => {
    expect(rangeDays('period', '2026-11-01', 'UTC', now)).toEqual({ start: '2026-11-01' })
  })

  it('waits for the period when it is not known yet', () => {
    expect(rangeDays('period', undefined, 'UTC', now)).toEqual({})
  })

  it('counts 30 days back in the owner time zone', () => {
    expect(rangeDays('30', '2026-11-01', 'America/Denver', now)).toEqual({ start: '2026-10-18' })
  })

  it('has no start for all time', () => {
    expect(rangeDays('all', '2026-11-01', 'UTC', now)).toEqual({})
  })
})

describe('one month as a range', () => {
  it('covers its days, first to last, and is named by its month', () => {
    expect(rangeDays('2026-02', undefined, 'UTC')).toEqual({
      start: '2026-02-01',
      end: '2026-02-28',
    })
    expect(rangeLabel('2026-02', 'en-US')).toBe('Feb 2026')
    expect(rangeLabel('30', 'en-US')).toBe('Last 30 days')
    expect(monthOf('2026-02-14')).toBe('2026-02')
  })

  it('is told apart from the other ranges', () => {
    expect(monthPicked('2026-02')).toBe('2026-02-01')
    expect(monthPicked('all')).toBeNull()
  })
})

describe('groupByDay', () => {
  it('groups newest-first transactions by day, keeping the order', () => {
    const txs = [
      transaction({ id: 'a', date: '2026-11-17', name: 'A' }),
      transaction({ id: 'b', date: '2026-11-17', name: 'B' }),
      transaction({ id: 'c', date: '2026-11-15', name: 'C' }),
    ]
    expect(groupByDay(txs).map(([day, items]) => [day, items.map((t) => t.id)])).toEqual([
      ['2026-11-17', ['a', 'b']],
      ['2026-11-15', ['c']],
    ])
  })

  it('returns nothing for no transactions', () => {
    expect(groupByDay([])).toEqual([])
  })
})

describe('parseRange and rangeParam', () => {
  it('reads each range from the address, and anything else as this period', () => {
    expect(parseRange('30')).toBe('30')
    expect(parseRange('all')).toBe('all')
    expect(parseRange('period')).toBe('period')
    expect(parseRange(null)).toBe('period')
    expect(parseRange('forever')).toBe('period')
    expect(parseRange('2026-10')).toBe('2026-10')
    expect(parseRange('2026-13')).toBe('period')
  })

  it('writes this period, the default, as nothing at all', () => {
    expect(rangeParam('period')).toBeNull()
    expect(rangeParam('30')).toBe('30')
    expect(rangeParam('all')).toBe('all')
  })
})
