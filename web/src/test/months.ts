// A calendar month's totals as get_monthly_totals returns them, for tests.

import type { MonthlyTotals, MonthTotals, UsualMonth } from '../lib/flows'

/** The months as get_monthly_totals returns them, the history starting where given. */
export function totalsOf(
  months: MonthTotals[],
  firstTransactionDate: string | null = null,
  usual: UsualMonth | null = null,
): MonthlyTotals {
  return { firstTransactionDate, months, usual }
}

/** A usual month of this pay and spending, as the server gives it. */
export function usualOf(payCents: number, spentCents: number, payEstimated = false): UsualMonth {
  return { payCents, spentCents, keptCents: payCents - spentCents, payEstimated }
}

export function month(
  start: string,
  incomeCents: number,
  spentCents: number,
  current = false,
  unfiledInCents = 0,
): MonthTotals {
  return { start, end: start, current, incomeCents, spentCents, unfiledInCents, categories: [] }
}
