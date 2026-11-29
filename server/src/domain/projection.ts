// Where spending lands by the end of a budget period: what is spent so far,
// plus the recent daily rate for each day still to come. The recent rate
// looks back over the last four weeks, whatever the period, so a projection
// does not start over every payday and one big purchase early in a period
// does not get stretched across all of it. Pure, no database.

import type { CategoryTotal } from './budget.js'

/** How far back the recent daily rate looks: four weeks, about two paychecks. */
export const RECENT_DAYS = 28

/**
 * Net spending per category over the recent days (today included), and how
 * many days that covers: RECENT_DAYS, or fewer when the history is shorter.
 */
export interface RecentSpending {
  days: number
  totals: CategoryTotal[]
}

/** Where the period would land, given what is spent and the days around today. */
export interface ProjectionInput {
  spentCents: number
  daysElapsed: number
  periodDays: number
  /** Net amount over the recent days, read the way spentCents is; null when there is no history. */
  recentCents: number | null
  recentDays: number
}

/**
 * Spent so far plus the recent daily rate for each day left. With no recent
 * history it falls back to this period's own daily rate, stretched across the
 * period. The days ahead never add less than nothing: a refund already in
 * hand is in spentCents, and none is expected to repeat.
 */
export function projectSpending(input: ProjectionInput): number {
  const { spentCents, daysElapsed, periodDays, recentCents, recentDays } = input
  const daysLeft = Math.max(0, periodDays - daysElapsed)
  if (recentCents === null || recentDays <= 0) {
    return daysElapsed > 0 ? Math.round((spentCents / daysElapsed) * periodDays) : spentCents
  }
  return spentCents + Math.max(0, Math.round((recentCents / recentDays) * daysLeft))
}
