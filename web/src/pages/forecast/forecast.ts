// Where this budget period is heading: each budgeted category's spending so
// far and where it lands at its recent daily rate, against its budget, and
// the bills still to come before the period ends. A fixed category (one that
// does not track pace, like rent) lands on its budget, or on what it already
// spent if more, as the budget's own total counts it. Pure.

import type { Bill, Budget, CategoryBudget } from '../../api/client'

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

/** Each budgeted spending category, those landing furthest past their budget first. */
export function categoryForecasts(budget: Budget): CategoryForecast[] {
  return budget.categories
    .filter((row) => row.kind === 'expense' && row.budgetCents !== null && row.budgetCents > 0)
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
    .sort(
      (a, b) =>
        b.landsCents / b.budgetCents - a.landsCents / a.budgetCents ||
        a.row.name.localeCompare(b.row.name),
    )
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

/** Bills not yet paid that fall due by `end`, soonest first. */
export function billsBefore(bills: Bill[], end: string): Bill[] {
  return bills
    .filter((bill) => bill.status !== 'paid' && bill.nextDueDate <= end)
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate) || a.name.localeCompare(b.name))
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
