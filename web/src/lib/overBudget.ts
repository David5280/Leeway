// Past the budget, what took it over, worked out apart from Home's card so it
// can be tested alone. Everything spent splits into two parts: what went to
// categories with a budget, and what went where no budget is set (categories
// without one, and spending not sorted yet). Beside them, the categories that
// ran past their own budget, and the biggest of the spending with no budget,
// so the owner sees which ones to look at first.

import type { Budget } from '../api/client'

/** A category named with one amount: how far over its budget, or what was spent. */
export interface NamedAmount {
  name: string
  cents: number
}

export interface OverBudget {
  budgetedCents: number
  /** Spent in categories that have a budget. */
  inBudgetsCents: number
  /** Spent where no budget is set, unsorted spending included. */
  noBudgetCents: number
  /** Categories past their own budget, furthest over first. */
  overCategories: NamedAmount[]
  /** The biggest spending with no budget, largest first. */
  topNoBudget: NamedAmount[]
}

/** How many names each list keeps: enough to act on, few enough to read at a glance. */
const NAMES_SHOWN = 3

const largestFirst = (a: NamedAmount, b: NamedAmount) => b.cents - a.cents

export function overBudget(budget: Budget): OverBudget {
  const expenses = budget.categories.filter((category) => category.kind === 'expense')
  const overCategories = expenses
    .filter(
      (category) => category.budgetCents !== null && category.spentCents > category.budgetCents,
    )
    .map((category) => ({
      name: category.name,
      cents: category.spentCents - category.budgetCents!,
    }))
  const noBudget = expenses
    .filter((category) => category.status === 'no_budget' && category.spentCents > 0)
    .map((category) => ({ name: category.name, cents: category.spentCents }))
  // Unsorted spending counts as spending with no budget, as the totals count it.
  if (budget.totals.uncategorizedCents > 0) {
    noBudget.push({ name: 'Not sorted yet', cents: budget.totals.uncategorizedCents })
  }
  return {
    budgetedCents: budget.totals.budgetedCents,
    inBudgetsCents: budget.totals.budgetedSpentCents,
    noBudgetCents: budget.totals.unbudgetedSpentCents,
    overCategories: overCategories.sort(largestFirst).slice(0, NAMES_SHOWN),
    topNoBudget: noBudget.sort(largestFirst).slice(0, NAMES_SHOWN),
  }
}
