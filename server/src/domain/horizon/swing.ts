// How rough the usual pace's payoff date is. What a usual month leaves is a
// small gap between two large sums, so a dinner or two moves it, and the date
// with it, by months. The date is said with where a little less spending a
// month, or a little more, would put it. Pure, and shared with the web app.

import { CARDS, lookAtUsual, type AheadChoice, type AheadFacts } from './ahead.js'

/** A month of spending is easily this far from the usual one. */
export const SWING_CENTS = 10_000

/** Dates closer together than this are one date, near enough. */
const ROUGH_MONTHS = 6

/** The months until the debt is gone on each side; null when it never is. */
export interface Swing {
  spendingLess: number | null
  spendingMore: number | null
}

/** Where the usual pace's date would be either way; null when it hardly moves, or there is no date to move. */
export function usualSwing(
  facts: AheadFacts,
  usualMonthlyCents: number,
  choice: AheadChoice,
): Swing | null {
  const monthsAt = (monthlyCents: number) =>
    lookAtUsual(facts, monthlyCents, choice)?.doneIn[CARDS] ?? null
  if (!monthsAt(usualMonthlyCents)) return null
  const spendingLess = monthsAt(usualMonthlyCents + SWING_CENTS)
  const spendingMore = monthsAt(usualMonthlyCents - SWING_CENTS)
  const apart = (spendingMore ?? Infinity) - (spendingLess ?? Infinity)
  return apart < ROUGH_MONTHS ? null : { spendingLess, spendingMore }
}
