// Where each budgeted category is heading this budget period: its spending so
// far and where it lands at its recent daily rate, against its own budget. The
// landing card on This month names the ones heading past (Landing.tsx), and
// its math lists them all (lib/drills/limit.ts). A fixed category (one that
// does not track pace, like rent) lands on its budget, or on what it already
// spent if more, as the budget's own total counts it. Pure.

import type { Budget, CategoryBudget } from '../../api/client'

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

/** How many categories the insight names before it counts the rest. */
const NAMED = 2

/**
 * Which categories are heading past their own budgets, furthest first; null
 * when none is. Only names: how far past in all is the spending limit's to say.
 */
export function forecastInsight(list: CategoryForecast[]): string | null {
  const names = list.filter((one) => one.overCents > 0).map((one) => one.row.name)
  if (names.length === 0) return null
  if (names.length === 1) return `${names[0]} is heading past its own budget.`
  if (names.length === 2) return `${names[0]} and ${names[1]} are heading past their own budgets.`
  const more = names.length - NAMED
  return `${names.slice(0, NAMED).join(', ')} and ${more} more are heading past their own budgets.`
}
