// What spending usually comes to in a period: the one reading every screen
// uses, so the Spending page's trend card and the Home shortcut always say
// the same usual. Pure.

import type { Output } from '../api/client'

type Trends = Output<'get_trends'>

/** Periods read for the usual: the current one and five before it. */
export const USUAL_PERIODS = 6

/** A period's spending beside the average of the periods before it. */
export interface PeriodAgainstUsual {
  spentCents: number
  usualCents: number
}

/**
 * How the period `period` periods back compares with the periods before it
 * in `trends` (oldest first). A period with nothing spent is left out of the
 * usual, as it is most likely from before the bank history starts. Null when
 * the period is not among them, or nothing before it makes a usual.
 */
export function againstUsual(trends: Trends, period: number): PeriodAgainstUsual | null {
  const index = trends.findIndex((one) => one.offset === period)
  const earlier = trends.slice(0, Math.max(index, 0)).filter((one) => one.spentCents > 0)
  if (index < 0 || earlier.length === 0) return null
  const total = earlier.reduce((sum, one) => sum + one.spentCents, 0)
  return { spentCents: trends[index]!.spentCents, usualCents: Math.round(total / earlier.length) }
}
