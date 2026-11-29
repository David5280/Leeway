import { describe, expect, it } from 'vitest'
import { computeBudget } from '../src/domain/budget.js'
import type { Category } from '../src/domain/categories.js'
import { projectSpending } from '../src/domain/projection.js'
import { settingsSchema } from '../src/domain/settings.js'
import { periodContaining } from '../src/lib/periods.js'

describe('projectSpending', () => {
  it('keeps one big purchase on day 1 from being stretched across the period', () => {
    // $1,000 on day 1 of 30, after four weeks of about $10 a day.
    const projected = projectSpending({
      spentCents: 100000,
      daysElapsed: 1,
      periodDays: 30,
      recentCents: 100000 + 27 * 1000,
      recentDays: 28,
    })
    expect(projected).toBe(100000 + Math.round((127000 / 28) * 29))
    // This period's own rate alone would have said $30,000.
    expect(projected).toBeLessThan(250000)
  })

  it('uses the days there are when the history is shorter than four weeks', () => {
    const projected = projectSpending({
      spentCents: 7000,
      daysElapsed: 17,
      periodDays: 30,
      recentCents: 7000,
      recentDays: 8,
    })
    expect(projected).toBe(7000 + Math.round((7000 / 8) * 13))
  })

  it('falls back to this period’s own rate with no history', () => {
    const input = { spentCents: 6000, daysElapsed: 10, periodDays: 30, recentDays: 0 }
    expect(projectSpending({ ...input, recentCents: null })).toBe(18000)
    expect(projectSpending({ ...input, daysElapsed: 0, recentCents: null })).toBe(6000)
  })

  it('adds nothing on the last day, and nothing for recent refunds', () => {
    const last = { spentCents: 6000, daysElapsed: 30, periodDays: 30, recentDays: 28 }
    expect(projectSpending({ ...last, recentCents: 28000 })).toBe(6000)
    expect(projectSpending({ ...last, daysElapsed: 20, recentCents: -500 })).toBe(6000)
  })
})

function category(id: string, fields: Partial<Category> = {}): Category {
  return {
    id,
    name: id,
    color: '#000000',
    icon: null,
    kind: 'expense',
    budgetCents: null,
    budgetCadence: 'month',
    warnAtPercent: null,
    trackPace: true,
    providerCategories: [],
    group: null,
    rollover: false,
    rolloverSince: null,
    position: 0,
    ...fields,
  }
}

describe('computeBudget with recent spending', () => {
  const settings = settingsSchema.parse({})
  const categories = [
    category('groceries', { budgetCents: 60000 }),
    category('pay', { kind: 'income' }),
    category('transfers', { kind: 'transfer' }),
  ]
  // The four weeks before: $20 a day on groceries and $5 a day uncategorized, a paycheck and a transfer.
  const recent = {
    days: 28,
    totals: [
      { categoryId: 'groceries', amountCents: 56000, count: 20 },
      { categoryId: null, amountCents: 14000, count: 4 },
      { categoryId: 'pay', amountCents: -300000, count: 2 },
      { categoryId: 'transfers', amountCents: 90000, count: 1 },
    ],
  }

  it('projects from the recent rate on the first day of a new period, not from day 1 alone', () => {
    const december = periodContaining('2026-12-01', { kind: 'monthly', startDay: 1 })
    const summary = computeBudget({
      settings,
      period: december,
      offset: 0,
      today: '2026-12-01',
      categories,
      totals: [{ categoryId: 'groceries', amountCents: 30000, count: 1 }],
      recent,
    })
    const groceries = summary.categories.find((c) => c.categoryId === 'groceries')!
    // Day 1 of 31: 30 days left at $20 a day, not $300 times 31.
    expect(groceries.projectedCents).toBe(30000 + 30 * 2000)
    // All spending adds the uncategorized $5 a day; the paycheck and the transfer are not spending.
    expect(summary.totals.projectedCents).toBe(30000 + 30 * 2500)
    expect(summary.totals.projectedBudgetedCents).toBe(30000 + 30 * 2000)
  })

  it('shows a past period as what it came to', () => {
    const october = periodContaining('2026-10-15', { kind: 'monthly', startDay: 1 })
    const summary = computeBudget({
      settings,
      period: october,
      offset: -1,
      today: '2026-11-17',
      categories,
      totals: [{ categoryId: 'groceries', amountCents: 45000, count: 9 }],
      recent,
    })
    expect(summary.categories[0]!.projectedCents).toBe(45000)
    expect(summary.totals.projectedCents).toBe(45000)
  })
})
