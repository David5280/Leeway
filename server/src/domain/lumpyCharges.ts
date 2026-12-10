// Charges every few months, a quarterly or yearly one, in a category with a
// budget: the budget sets money aside for them on its own. Each period the
// category leaves unspent since the charge last landed carries forward, as
// rollover carries it, so the period the charge lands in draws on what built
// up instead of reading as far over. Nothing is stored: the cycle is read
// from the charges each time, so it follows them as they move. Pure.

import type { IsoDate } from '../lib/dates.js'
import { periodContaining, type PeriodConfig } from '../lib/periods.js'
import type { Category } from './categories.js'
import type { Found, PastTransaction } from './recurringSeries.js'

/** Cadences long enough that each charge lands whole in one budget period. */
const LUMPY = new Set(['quarter', 'year'])

/**
 * For each category holding a quarterly or yearly charge, the day its
 * money starts building toward the next one: the first day of the period
 * after the one the charge last landed in before `start`. The latest such
 * day when a category holds more than one.
 */
export function cycleStarts(
  found: Found<PastTransaction>[],
  start: IsoDate,
  config: PeriodConfig,
): Map<string, IsoDate> {
  const starts = new Map<string, IsoDate>()
  for (const { series, charges } of found) {
    const { categoryId } = series
    if (series.direction !== 'out' || !LUMPY.has(series.cadence) || categoryId === null) continue
    const landed = charges.filter((charge) => charge.date < start).at(-1)
    if (!landed) continue
    const since = periodContaining(landed.date, config).end
    const known = starts.get(categoryId)
    if (!known || since > known) starts.set(categoryId, since)
  }
  return starts
}

/**
 * The categories as the budget reads them: one with a budget that holds a
 * lumpy charge carries from its cycle's start, unless the owner turned
 * rollover on for it, whose own setting stands.
 */
export function withCycleRollover(
  categories: Category[],
  starts: Map<string, IsoDate>,
): Category[] {
  return categories.map((category) => {
    const since = starts.get(category.id)
    if (!since || category.rollover || category.budgetCents === null) return category
    return { ...category, rollover: true, rolloverSince: since }
  })
}
