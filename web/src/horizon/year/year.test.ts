import { describe, expect, it } from 'vitest'
import type { MonthlyTotals } from '../../lib/flows'
import { bandsOf, bestAndWorst, yearOf, yearsKnown, yearToOpen, yearTurning } from './year'

const CATEGORIES = [
  { id: 'rent', name: 'Rent', kind: 'expense' as const },
  { id: 'food', name: 'Food', kind: 'expense' as const },
  { id: 'back', name: 'Returned', kind: 'expense' as const },
  { id: 'pay', name: 'Pay', kind: 'income' as const },
  { id: 'moves', name: 'Transfers', kind: 'transfer' as const },
]

/** A month with $1,000 in, $700 out: rent $500, food $100 and $100 never sorted. */
const month = (start: string, fields: Partial<MonthlyTotals['months'][number]> = {}) => ({
  start,
  end: start,
  current: false,
  incomeCents: 90_000,
  unfiledInCents: 10_000,
  spentCents: 70_000,
  categories: [
    { categoryId: 'rent', amountCents: 50_000 },
    { categoryId: 'food', amountCents: 10_000 },
    { categoryId: 'back', amountCents: -5_000 },
    { categoryId: 'pay', amountCents: -90_000 },
    { categoryId: 'moves', amountCents: 40_000 },
    { categoryId: null, amountCents: 0 },
  ],
  ...fields,
})

const totals = (...months: MonthlyTotals['months']): MonthlyTotals => ({
  firstTransactionDate: '2025-11-01',
  months,
  usual: null,
})

const TWO_YEARS = totals(month('2025-12-01'), month('2026-01-01'), month('2026-02-01'))

describe('yearOf', () => {
  it('adds up its own months, with where the money went and what was kept', () => {
    expect(yearOf(TWO_YEARS, CATEGORIES, 2026)).toMatchObject({
      year: 2026,
      inCents: 200_000,
      outCents: 140_000,
      keptCents: 60_000,
      parts: [
        { categoryId: 'rent', name: 'Rent', cents: 100_000 },
        { categoryId: 'food', name: 'Food', cents: 20_000 },
        // Never sorted. Pay, moves and money that came back are no place it went.
        { categoryId: null, name: 'Everything else', cents: 20_000 },
      ],
    })
  })

  it('puts the smallest together once there are more than it can name', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      id: `c${index}`,
      name: `Place ${index}`,
      kind: 'expense' as const,
    }))
    const categories = many.map(({ id }, index) => ({
      categoryId: id,
      amountCents: 1_000 * (index + 1),
    }))
    const spent = month('2026-01-01', { spentCents: 45_000, categories })
    const { parts } = yearOf(totals(spent), many, 2026)!
    expect(parts).toHaveLength(8)
    expect(parts[0]!.name).toBe('Place 8')
    expect(parts.at(-1)).toEqual({ categoryId: null, name: 'Everything else', cents: 3_000 })
  })

  it('has no rest when every dollar is named, and is nothing for a year with no months', () => {
    const named = month('2026-01-01', { spentCents: 60_000 })
    expect(yearOf(totals(named), CATEGORIES, 2026)!.parts).toHaveLength(2)
    expect(yearOf(TWO_YEARS, CATEGORIES, 2024)).toBeNull()
  })

  it('is nothing while no money has moved', () => {
    const still = { incomeCents: 0, unfiledInCents: 0, spentCents: 0, categories: [] }
    expect(yearOf(totals(month('2026-01-01', still)), CATEGORIES, 2026)).toBeNull()
  })
})

describe('the year to open on', () => {
  it('is the latest, or the one just over while January runs', () => {
    expect(yearsKnown(TWO_YEARS)).toEqual([2026, 2025])
    expect(yearToOpen([2026, 2025], '2026-12-26')).toBe(2026)
    expect(yearToOpen([2026, 2025], '2026-01-31')).toBe(2025)
    expect(yearToOpen([2026, 2025], '2026-02-01')).toBe(2026)
    expect(yearToOpen([2026], '2026-01-10')).toBe(2026)
    expect(yearToOpen([], '2026-01-10')).toBeNull()
  })
})

describe('yearTurning', () => {
  it('is from the middle of December until the end of January', () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-31', '2027-01-31', '2027-02-01']
    expect(days.map(yearTurning)).toEqual([null, 2026, 2026, 2026, null])
  })
})

describe('bestAndWorst', () => {
  const kept = (start: string, keptCents: number, current = false) => ({
    ...{ start, incomeCents: 0, spentCents: 0, keptCents, current },
  })

  it('leaves out the month still running', () => {
    const months = [kept('a', 100), kept('b', -50), kept('c', 300), kept('d', 900, true)]
    expect(bestAndWorst(months)).toMatchObject({ best: { start: 'c' }, worst: { start: 'b' } })
  })

  it('needs two finished months to compare', () => {
    expect(bestAndWorst([kept('a', 100), kept('b', 1, true)])).toBeNull()
  })
})

describe('bandsOf', () => {
  it('lands each band in the middle of a row a finger can press', () => {
    // 300 pixels for $4: $3 and $1. Both rows are taller than the least.
    expect(bandsOf([300, 100], 400, 50)).toEqual([
      { from: 0, thick: 300, to: 0, row: 300 },
      { from: 300, thick: 100, to: 300, row: 100 },
    ])
  })

  it('gives a thin one a whole row, and starts the river in the middle of them all', () => {
    const bands = bandsOf([90, 5, 5], 100, 40)
    expect(bands.map((band) => band.row)).toEqual([90, 40, 40])
    expect(bands.map((band) => band.from)).toEqual([35, 125, 130])
    expect(bands.map((band) => band.to)).toEqual([0, 107.5, 147.5])
  })
})
