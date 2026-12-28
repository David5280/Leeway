// Closing out the pay period that just ended: what there was to spend, what
// was spent of it, and the leftover. Pure.
//
// With a paycheck plan kept for the period, that is the plan's spending money,
// the limit every screen measured the period by (spendingLimit.ts). Without
// one, everyday spending is the flexible budgets: expense categories with a
// budget that track pace. Fixed bills (pace off) are paid whatever happens,
// so they belong to the new paycheck's plan, not to what was left over. A
// category that rolls over keeps its own balance, carried into the next
// period, so it is never part of the leftover either.
// Transfers between the owner's own accounts are never spending: the totals
// come in already without them (categoryTotals.ts). Plaid's sign holds, so
// money out is positive and a refund takes spending down.

import { addDays, daysBetween, type IsoDate } from '../../lib/dates.js'
import { convertBudget } from '../../lib/periods.js'
import type { CategoryTotal } from '../budget.js'
import type { Category } from '../categories.js'
import { partsOf } from '../limitParts.js'
import type { LimitBy } from '../spendingLimit.js'
import type { PlanSpent } from './progressFacts.js'
import type { ClosedPeriod } from './window.js'

export interface CloseOutRow {
  /** Null for spending not sorted yet, which only a plan counts. */
  categoryId: string | null
  name: string
  /** One pay period's share of the category's budget; null by a plan, which holds categories together. */
  budgetCents: number | null
  spentCents: number
  /** Budget less spending: negative when the category went over; null by a plan. */
  leftCents: number | null
}

export interface CloseOut {
  /** What it was measured against: the period's own paycheck plan, or the budgets without one. */
  by: LimitBy
  start: IsoDate
  /** The last day of the pay period, included. */
  end: IsoDate
  days: number
  /** The plan's spending money, or one pay period's worth of the flexible budgets. */
  budgetedCents: number
  /** What was spent of it over the period. */
  spentCents: number
  /** The budget less spending: negative when spending went over. */
  leftoverCents: number
  /** Where a plan's money went, the most first; or each flexible budget, the one with the most left first. */
  categories: CloseOutRow[]
}

/** Whether a category is everyday spending: an expense with a budget that tracks pace. */
export const isFlexible = (category: Category): boolean =>
  category.kind === 'expense' && category.budgetCents !== null && category.trackPace

/** Whether what a category leaves unspent is leftover: flexible, and not carried forward. */
const leavesLeftover = (category: Category): boolean => isFlexible(category) && !category.rollover

/** The close-out's dates and leftover, from what there was to spend and what was. */
function closed(
  by: LimitBy,
  period: ClosedPeriod,
  budgetedCents: number,
  spentCents: number,
  categories: CloseOutRow[],
): CloseOut {
  return {
    by,
    start: period.start,
    end: addDays(period.end, -1),
    days: daysBetween(period.start, period.end),
    budgetedCents,
    spentCents,
    leftoverCents: budgetedCents - spentCents,
    categories,
  }
}

/** The close-out of a pay period against the paycheck plan kept for it. */
export function closeOutPlan(
  limitCents: number,
  spent: Pick<PlanSpent, 'spentCents' | 'byCategory'>,
  categories: ReadonlyMap<string, Pick<Category, 'name' | 'color'>>,
  period: ClosedPeriod,
): CloseOut {
  const rows = partsOf(spent.byCategory, categories).map(
    ({ categoryId, name, cents }): CloseOutRow => ({
      categoryId,
      name,
      budgetCents: null,
      spentCents: cents,
      leftCents: null,
    }),
  )
  return closed('plan', period, limitCents, spent.spentCents, rows)
}

/**
 * The close-out of a pay period against the flexible budgets. Each counts one
 * pay period's share whatever the period's length, so a payday moved a day or
 * two early by a weekend or holiday never shrinks the budget it is measured
 * against.
 */
export function closeOut(
  categories: Category[],
  totals: CategoryTotal[],
  period: ClosedPeriod,
): CloseOut {
  const spent = new Map(totals.map((total) => [total.categoryId, total.amountCents]))
  const rows = categories.filter(leavesLeftover).map((category) => {
    const budgetCents = convertBudget(category.budgetCents!, category.budgetCadence, period.cadence)
    const spentCents = spent.get(category.id) ?? 0
    const { id: categoryId, name } = category
    return { categoryId, name, budgetCents, spentCents, leftCents: budgetCents - spentCents }
  })
  const budgetedCents = rows.reduce((sum, row) => sum + row.budgetCents, 0)
  const spentCents = rows.reduce((sum, row) => sum + row.spentCents, 0)
  rows.sort((a, b) => b.leftCents - a.leftCents || a.name.localeCompare(b.name))
  return closed('budget', period, budgetedCents, spentCents, rows)
}
