import { describe, expect, it } from 'vitest'
import type { MonthlyTotals } from '../../lib/flows'
import { yearBeside } from './beside'

const CATEGORIES = [
  { id: 'rent', name: 'Rent', kind: 'expense' as const },
  { id: 'food', name: 'Food', kind: 'expense' as const },
  { id: 'trips', name: 'Trips', kind: 'expense' as const },
  { id: 'moves', name: 'Transfers', kind: 'transfer' as const },
]

type Spent = Record<string, number>

/** A month with this much in, spent like this. */
const month = (start: string, incomeCents: number, spent: Spent, current = false) => ({
  ...{ start, end: start, current, incomeCents, unfiledInCents: 0 },
  spentCents: (spent.rent ?? 0) + (spent.food ?? 0) + (spent.trips ?? 0),
  categories: Object.entries(spent).map(([categoryId, amountCents]) => ({
    categoryId,
    amountCents,
  })),
})

/** The first `count` months of a year, all alike. */
const months = (year: number, count: number, incomeCents: number, spent: Spent) =>
  Array.from({ length: count }, (_, i) =>
    month(`${year}-${String(i + 1).padStart(2, '0')}-01`, incomeCents, spent),
  )

const totals = (...all: MonthlyTotals['months']): MonthlyTotals => ({
  ...{ firstTransactionDate: all[0]!.start, months: all, usual: null },
})

const BEFORE = { rent: 100_000, food: 40_000, moves: 5_000 }
const NOW = { rent: 100_500, food: 25_000, trips: 30_000, moves: 90_000 }

describe('yearBeside', () => {
  it('sets a year beside the one before, with what moved the most first', () => {
    const all = totals(...months(2025, 12, 200_000, BEFORE), ...months(2026, 12, 210_000, NOW))
    expect(yearBeside(all, CATEGORIES, 2026)).toEqual({
      ...{ year: 2026, before: 2025, months: 12 },
      inCents: { now: 2_520_000, before: 2_400_000 },
      outCents: { now: 1_866_000, before: 1_680_000 },
      // Rent moved $5 a month, which is about the same, and moves are no spending.
      changed: [
        { categoryId: 'trips', name: 'Trips', nowCents: 360_000, beforeCents: 0 },
        { categoryId: 'food', name: 'Food', nowCents: 300_000, beforeCents: 480_000 },
      ],
    })
  })

  it('counts only the finished months both years have', () => {
    const all = totals(
      // From March, and this year only to a June still running.
      ...months(2025, 12, 200_000, BEFORE).slice(2),
      ...months(2026, 5, 200_000, BEFORE),
      month('2026-06-01', 0, { rent: 900_000 }, true),
    )
    expect(yearBeside(all, CATEGORIES, 2026)).toMatchObject({
      months: 3,
      inCents: { now: 600_000, before: 600_000 },
      outCents: { now: 420_000, before: 420_000 },
      changed: [],
    })
  })

  it('says nothing with too few months in both, or no year before', () => {
    const all = totals(
      ...months(2025, 12, 200_000, BEFORE).slice(2),
      ...months(2026, 4, 200_000, NOW),
    )
    expect(yearBeside(all, CATEGORIES, 2026)).toBeNull()
    expect(yearBeside(all, CATEGORIES, 2025)).toBeNull()
  })

  it('lists six at most', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      ...{ id: `c${i}`, name: `Kind ${i}`, kind: 'expense' as const },
    }))
    const spent = Object.fromEntries(many.map(({ id }, i) => [id, 10_000 + i * 1_000]))
    const all = totals(...months(2025, 3, 0, { rent: 1 }), ...months(2026, 3, 0, spent))
    const { changed } = yearBeside(all, many, 2026)!
    expect(changed.map((one) => one.name)).toEqual([7, 6, 5, 4, 3, 2].map((i) => `Kind ${i}`))
  })
})
