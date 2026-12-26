import { describe, expect, it } from 'vitest'
import { computeBudget } from '../src/domain/budget.js'
import type { Category } from '../src/domain/categories.js'
import {
  projectSpending,
  recentOf,
  scheduledBefore,
  type ScheduledCharge,
} from '../src/domain/projection.js'
import type { Found, PastTransaction } from '../src/domain/recurringSeries.js'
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
      scheduledCents: 0,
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
      scheduledCents: 0,
    })
    expect(projected).toBe(7000 + Math.round((7000 / 8) * 13))
  })

  it('falls back to this period’s own rate with no history', () => {
    const input = {
      spentCents: 6000,
      daysElapsed: 10,
      periodDays: 30,
      recentDays: 0,
      scheduledCents: 0,
    }
    expect(projectSpending({ ...input, recentCents: null })).toBe(18000)
    expect(projectSpending({ ...input, daysElapsed: 0, recentCents: null })).toBe(6000)
  })

  it('adds nothing on the last day, and nothing for recent refunds', () => {
    const last = {
      spentCents: 6000,
      daysElapsed: 30,
      periodDays: 30,
      recentDays: 28,
      scheduledCents: 0,
    }
    expect(projectSpending({ ...last, recentCents: 28000 })).toBe(6000)
    expect(projectSpending({ ...last, daysElapsed: 20, recentCents: -500 })).toBe(6000)
  })

  it('adds the repeating charges still to come on top of the steady rate', () => {
    const input = { spentCents: 6000, daysElapsed: 10, periodDays: 30, recentDays: 28 }
    // $10 a day for 20 days, and a $425.65 car payment due before the end.
    expect(projectSpending({ ...input, recentCents: 28000, scheduledCents: 42565 })).toBe(
      6000 + 20000 + 42565,
    )
  })
})

/** A series found in history: its charges and when it comes next, as recurring detection gives it. */
function found(
  categoryId: string | null,
  dates: string[],
  amountCents: number,
  series: Partial<Found<PastTransaction>['series']> = {},
): Found<PastTransaction> {
  const charges = dates.map((date) => ({
    date,
    merchantName: 'Hyundai',
    name: 'HYUNDAI',
    amountCents,
    categoryId,
  }))
  return {
    charges,
    last: charges.at(-1)!,
    series: {
      direction: amountCents > 0 ? 'out' : 'in',
      cadence: 'month',
      typicalAmountCents: Math.abs(amountCents),
      nextDate: '2026-12-09',
      categoryId,
      ...series,
    } as Found<PastTransaction>['series'],
  }
}

describe('recentOf', () => {
  it('takes repeating charges out of the recent totals and keeps them on their schedule', () => {
    const totals = [
      { categoryId: 'car', amountCents: 85130, count: 2 },
      { categoryId: 'groceries', amountCents: 56000, count: 20 },
      { categoryId: 'pay', amountCents: -622026, count: 2 },
    ]
    // Two car payments fall inside the four weeks, and one before them; two paychecks too.
    const recent = recentOf(
      [totals],
      [
        found('car', ['2026-10-09', '2026-11-09', '2026-12-08'], 42565),
        found('pay', ['2026-11-13', '2026-11-27'], -311013, {
          cadence: 'biweek',
          nextDate: '2026-12-11',
        }),
      ],
      [],
      [{ start: '2026-11-11', end: '2026-12-09' }],
    )
    // The October payment was never in the totals, so only the two inside come out.
    expect(recent).toEqual({
      days: 28,
      totals: [{ categoryId: 'car', amountCents: 42565, count: 1 }, totals[1]],
      scheduled: [
        { categoryId: 'car', cadence: 'month', nextDate: '2026-12-09', amountCents: 42565 },
        { categoryId: 'pay', cadence: 'biweek', nextDate: '2026-12-11', amountCents: -311013 },
      ],
    })
  })
})

describe('scheduledBefore', () => {
  const charge = (fields: Partial<ScheduledCharge>): ScheduledCharge => ({
    categoryId: 'car',
    cadence: 'month',
    nextDate: '2026-12-14',
    amountCents: 42565,
    ...fields,
  })

  it('counts each date of a series before the end, a late one included, per category', () => {
    const byCategory = scheduledBefore(
      [
        charge({}),
        // Two days late, still to come.
        charge({ categoryId: 'insurance', nextDate: '2026-12-07', amountCents: 32986 }),
        charge({ categoryId: 'gym', cadence: 'week', nextDate: '2026-12-10', amountCents: 1500 }),
        charge({
          categoryId: 'pay',
          cadence: 'biweek',
          nextDate: '2026-12-11',
          amountCents: -311013,
        }),
      ],
      '2026-12-25',
    )
    expect([...byCategory]).toEqual([
      ['car', 42565],
      ['insurance', 32986],
      ['gym', 3 * 1500],
      ['pay', -311013],
    ])
  })

  it('leaves out a series next due on the end or after it', () => {
    expect(scheduledBefore([charge({ nextDate: '2026-12-25' })], '2026-12-25').size).toBe(0)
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
    scheduled: [],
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

  it('adds repeating charges due before the period ends, in their category and the totals', () => {
    const december = periodContaining('2026-12-01', { kind: 'monthly', startDay: 1 })
    const summary = computeBudget({
      settings,
      period: december,
      offset: 0,
      today: '2026-12-01',
      categories: [...categories, category('car')],
      totals: [],
      recent: {
        days: 28,
        // The paychecks repeat, so they are on their schedule and out of the totals.
        totals: recent.totals.filter((t) => t.categoryId !== 'pay'),
        scheduled: [
          { categoryId: 'car', cadence: 'month', nextDate: '2026-12-14', amountCents: 42565 },
          { categoryId: 'pay', cadence: 'biweek', nextDate: '2026-12-11', amountCents: -311013 },
        ],
      },
    })
    const row = (id: string) => summary.categories.find((c) => c.categoryId === id)!
    expect(row('car').projectedCents).toBe(42565)
    // Two paydays fall in December, received as positive amounts.
    expect(row('pay').projectedCents).toBe(2 * 311013)
    // All spending: groceries and uncategorized at their rate, plus the car payment; never pay.
    expect(summary.totals.projectedCents).toBe(30 * 2500 + 42565)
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
