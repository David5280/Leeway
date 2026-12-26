import { describe, expect, it } from 'vitest'
import { category } from '../../test/fake'
import { UNCATEGORIZED } from '../../pages/transactions/useActivityFilters'
import { aboutWords, againstAverage, amountOf, wayOf, type MonthTotal, type Totals } from './months'

const month = (fields: Partial<MonthTotal> = {}): MonthTotal => ({
  start: '2026-10-01',
  current: false,
  spentCents: 0,
  incomeCents: 0,
  count: 1,
  ...fields,
})

const totals = (months: MonthTotal[]): Totals => ({
  total: { spentCents: 0, incomeCents: 0, count: 0 },
  biggest: null,
  months,
  averageMonth: null,
})

describe('wayOf', () => {
  it('is money in only when more comes in than goes out', () => {
    expect(wayOf(totals([month({ incomeCents: 500, spentCents: 100 })]))).toBe('income')
    expect(wayOf(totals([month({ incomeCents: 100, spentCents: 100 })]))).toBe('spent')
    expect(wayOf(totals([month({ spentCents: -500 })]))).toBe('spent')
  })
})

describe('amountOf', () => {
  it('is the amount that goes that way', () => {
    const one = month({ incomeCents: 500, spentCents: 100 })
    expect([amountOf(one, 'income'), amountOf(one, 'spent')]).toEqual([500, 100])
  })
})

describe('againstAverage', () => {
  const average = { spentCents: 1_000, incomeCents: 0 }

  it('is how far a whole month is from it', () => {
    expect(againstAverage(month({ spentCents: 1_250 }), average, 'spent')).toBe(250)
    expect(againstAverage(month({ spentCents: 900 }), average, 'spent')).toBe(-100)
  })

  it('says nothing of the running month, or with no average yet', () => {
    expect(againstAverage(month({ current: true }), average, 'spent')).toBeNull()
    expect(againstAverage(month(), null, 'spent')).toBeNull()
  })
})

describe('aboutWords', () => {
  const dining = category('Dining')
  const nothing = { search: '', categoryId: null, merchant: null, tag: null, accountId: null }
  const about = (changes: Partial<Parameters<typeof aboutWords>[0]>, accountName?: string) =>
    aboutWords({ ...nothing, ...changes }, { categories: [dining], accountName })

  it('is empty when nothing narrows it', () => {
    expect(about({})).toBe('')
    expect(about({ search: '  ' })).toBe('')
  })

  it('names each filter, and all of them together', () => {
    expect(about({ search: ' coffee ' })).toBe('on “coffee”')
    expect(about({ categoryId: UNCATEGORIZED })).toBe('with no category yet')
    expect(about({ merchant: { id: 't1', name: 'Bean House' } })).toBe('at Bean House')
    expect(about({ merchant: { id: 't1', name: null } })).toBe('at this place')
    expect(about({ categoryId: dining.id, tag: 'trip', accountId: 'a' }, 'Blue Card')).toBe(
      'on Dining tagged trip with Blue Card',
    )
    expect(about({ accountId: 'a' })).toBe('with this account')
  })
})
