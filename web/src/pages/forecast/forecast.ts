// Where this budget period is heading: each budgeted category's spending so
// far and where it lands at its recent daily rate, against its budget, and
// the bills still to come before the period ends. A fixed category (one that
// does not track pace, like rent) lands on its budget, or on what it already
// spent if more, as the budget's own total counts it. Pure.

import { occurrences } from '../../../../server/src/lib/schedule'
import type { Bill, Budget, CategoryBudget } from '../../api/client'
import { addDays } from '../../lib/dates'

/** One budgeted category, so far and at the period's end. */
export interface CategoryForecast {
  row: CategoryBudget
  spentCents: number
  landsCents: number
  budgetCents: number
  /** How far past its budget it lands; 0 when it stays inside. */
  overCents: number
}

/** Where a category lands: a fixed one at its budget or what it spent, a flexible one at its pace. */
function landing(row: CategoryBudget, budgetCents: number): number {
  if (row.pace === null) return Math.max(row.spentCents, budgetCents)
  return Math.max(row.spentCents, row.projectedCents)
}

/** How far past its budget a category lands, as a share of it; a budget of $0 or less counts as a cent. */
const share = (one: CategoryForecast) => one.landsCents / Math.max(one.budgetCents, 1)

/**
 * Each budgeted spending category, those landing furthest past their budget
 * first: every one the budget's own totals count, a $0 budget and one an
 * earlier overspend carried below zero included, so the list adds up to them.
 */
export function categoryForecasts(budget: Budget): CategoryForecast[] {
  return budget.categories
    .filter((row) => row.kind === 'expense' && row.budgetCents !== null)
    .map((row) => {
      const budgetCents = row.budgetCents!
      const landsCents = landing(row, budgetCents)
      return {
        row,
        spentCents: Math.max(0, row.spentCents),
        landsCents,
        budgetCents,
        overCents: Math.max(0, landsCents - budgetCents),
      }
    })
    .sort((a, b) => share(b) - share(a) || a.row.name.localeCompare(b.row.name))
}

/**
 * A forecast as three widths on one track, as percents of the larger of what
 * it lands at and its budget: spent, the rest still to come, and the budget's tick.
 */
export function forecastBar(one: CategoryForecast): {
  spent: number
  toCome: number
  budget: number
} {
  const scale = Math.max(one.landsCents, one.budgetCents)
  const percent = (cents: number) => (scale > 0 ? (cents / scale) * 100 : 0)
  return {
    spent: percent(one.spentCents),
    toCome: percent(one.landsCents - one.spentCents),
    budget: percent(one.budgetCents),
  }
}

/** A bill still to pay before the period ends: each date it falls due, and what they come to. */
export interface BillDue {
  bill: Bill
  dates: string[]
  cents: number
}

/**
 * The bills still to pay by `end`, soonest first. A bill's next due date is
 * the first one not yet paid, overdue or not; one due weekly comes due again
 * on each date of its series before the end, as the server counts it.
 */
export function billsDue(bills: Bill[], end: string): BillDue[] {
  return bills
    .filter((bill) => bill.nextDueDate <= end)
    .map((bill) => {
      const later = occurrences(bill.anchorDate, bill.cadence, addDays(bill.nextDueDate, 1), end)
      const dates = [bill.nextDueDate, ...later]
      return { bill, dates, cents: bill.amountCents * dates.length }
    })
    .sort(
      (a, b) =>
        a.bill.nextDueDate.localeCompare(b.bill.nextDueDate) ||
        a.bill.name.localeCompare(b.bill.name),
    )
}

/**
 * The one thing the forecast says, in a sentence: which categories land past
 * their budget, and by how much together, or that every one stays inside.
 */
export function forecastInsight(
  list: CategoryForecast[],
  money: (cents: number) => string,
): string {
  const over = list.filter((one) => one.overCents > 0)
  if (list.length === 0) return 'No category has a budget to measure against yet.'
  if (over.length === 0) return 'Every budget lands inside at this pace.'
  const total = over.reduce((sum, one) => sum + one.overCents, 0)
  if (over.length === 1) return `${over[0]!.row.name} lands ${money(total)} past its budget.`
  // The one furthest past in dollars, which may not be first in the list (sorted by share).
  const most = over.reduce((top, one) => (one.overCents > top.overCents ? one : top))
  return `${over.length} budgets land ${money(total)} past them, the most in ${most.row.name}.`
}
