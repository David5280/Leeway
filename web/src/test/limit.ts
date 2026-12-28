// The spending limit as get_spending_limit returns it: a paycheck plan's, or
// the one a budget makes before a plan is kept, for the pages that follow it.

import type { Budget } from '../api/client'
import type { SpendingLimit } from '../lib/spendingLimit'

/** The day `index` days after `start`, both within one month. */
const dayAfter = (start: string, index: number) =>
  `${start.slice(0, 8)}${String(Number(start.slice(8)) + index).padStart(2, '0')}`

/**
 * A two week plan leaving $600 to spend from Nov 13, with this much spent by
 * the end of each day so far, all of it on groceries unless `extra` says.
 */
export function planLimit(spent: number[], extra: Partial<SpendingLimit> = {}): SpendingLimit {
  const start = '2026-11-13'
  const spentCents = spent.at(-1) ?? 0
  const limitCents = extra.limitCents ?? 60_000
  return {
    by: 'plan',
    start,
    end: '2026-11-26',
    days: 14,
    limitCents,
    spentCents,
    leftCents: limitCents - spentCents,
    projectedCents: spentCents,
    cumulative: spent.map((cents, i) => ({ date: dayAfter(start, i), cents })),
    parts:
      spentCents > 0
        ? [{ categoryId: 'cat-food', name: 'Groceries', color: '#2F9E6E', cents: spentCents }]
        : [],
    ...extra,
  }
}

/** The limit a budget makes, spent evenly so far; null when nothing is budgeted, as the server gives it. */
export function budgetLimit(budget: Budget): SpendingLimit | null {
  const { period, totals, categories } = budget
  if (!categories.some((row) => row.kind === 'expense' && row.budgetCents !== null)) return null
  const spentCents = totals.budgetedSpentCents + totals.unbudgetedSpentCents
  const { start, end, days, daysElapsed } = period
  return {
    by: 'budget',
    start,
    end,
    days,
    limitCents: totals.budgetedCents - totals.setAsideCents,
    spentCents,
    leftCents: totals.leewayCents,
    projectedCents: totals.projectedEverydayCents,
    cumulative: Array.from({ length: daysElapsed }, (_, i) => ({
      date: dayAfter(start, i),
      cents: Math.round((spentCents * (i + 1)) / daysElapsed),
    })),
    parts: categories
      .filter((row) => row.kind === 'expense' && row.status !== 'bills' && row.spentCents > 0)
      .map(({ categoryId, name, color, spentCents: cents }) => ({ categoryId, name, color, cents }))
      .sort((a, b) => b.cents - a.cents),
  }
}
