// One category's numbers for a budget period, and the alert it raises. Pure, no database.

import { formatCents } from '../lib/money.js'
import { cadenceOf, convertBudget, type Period } from '../lib/periods.js'
import type { Category } from './categories.js'
import { projectSpending } from './projection.js'
import { periodConfig, type Settings } from './settings.js'

/**
 * How a category stands against its budget. 'bills' is a category with no
 * budget that a tracked bill is filed under: its spending is a bill, which
 * safe to spend holds, so it stays out of the budgets' room (budget.ts).
 */
export type BudgetStatus = 'no_budget' | 'bills' | 'ok' | 'warning' | 'over'
export type Pace = 'under' | 'on' | 'over'

export interface CategoryBudget {
  categoryId: string
  name: string
  color: string
  icon: string | null
  kind: 'expense' | 'income'
  /** The heading the category is listed under, or null. */
  group: string | null
  /**
   * This period's budget: the category's own, converted from its cadence,
   * plus anything rolled over. Null means no budget.
   */
  budgetCents: number | null
  /** Whether unspent (or overspent) budget carries into the next period. */
  rollover: boolean
  /** What carried in from earlier periods (negative after overspending); null without rollover. */
  carriedCents: number | null
  /** Expense: net spending (refunds subtract). Income: money received. */
  spentCents: number
  leftCents: number | null
  percentUsed: number | null
  warnAtPercent: number
  status: BudgetStatus
  /** Where spending would be if it were spread evenly across the period. */
  expectedByNowCents: number | null
  pace: Pace | null
  /** Where the period lands: spent so far plus the recent daily rate for the days left (projection.ts). */
  projectedCents: number
}

export interface BudgetAlert {
  categoryId: string
  level: 'over' | 'warning' | 'pace'
  message: string
}

/** Where today falls in the period, shared by every category's math. */
export interface PeriodPosition {
  period: Period
  daysElapsed: number
  isCurrent: boolean
  /**
   * Net amount per category over the recent days before today and for today
   * so far, repeating charges taken out, how many days, and what the
   * repeating charges still come to before the period ends; null without history.
   */
  recent: {
    days: number
    byCategory: Map<string | null, number>
    today: Map<string | null, number>
    scheduled: Map<string | null, number>
  } | null
}

/** The margin (a share of the budget) keeps a few dollars early on from reading as "over pace". */
function paceOf(spent: number, expected: number, budget: number, tolerance: number): Pace {
  const margin = budget * tolerance
  if (spent > expected + margin) return 'over'
  if (spent < expected - margin) return 'under'
  return 'on'
}

function statusOf(spent: number, budget: number, warnAtPercent: number): BudgetStatus {
  if (spent > budget) return 'over'
  if (spent > 0 && spent >= (budget * warnAtPercent) / 100) return 'warning'
  return 'ok'
}

function percentUsed(spent: number, budget: number | null): number | null {
  if (budget === null) return null
  // Nothing to spend (a zero budget, or an overspend rolled over) is fully used
  // once anything is spent or owed, not a division by zero.
  if (budget <= 0) return spent > 0 || budget < 0 ? 100 : null
  return Math.round((spent / budget) * 100)
}

/** The category's own budget for this period, and what rolled into it. */
function budgetParts(category: Category, settings: Settings, carries: Map<string, number>) {
  const base =
    category.budgetCents === null
      ? null
      : convertBudget(
          category.budgetCents,
          category.budgetCadence,
          cadenceOf(periodConfig(settings)),
        )
  const carried = category.rollover && base !== null ? (carries.get(category.id) ?? 0) : null
  return { budget: base === null ? null : base + (carried ?? 0), carried }
}

/**
 * Where spending lands by the end of the period. `read` counts the recent
 * days, and the charges still to come, the way `spentCents` was counted. Only
 * a period in progress has a rate to project from; otherwise the total is final.
 */
export function landsAt(
  { period, daysElapsed, isCurrent, recent }: PeriodPosition,
  spentCents: number,
  read: (byCategory: Map<string | null, number>) => number,
): number {
  if (!isCurrent) return spentCents
  return projectSpending({
    spentCents,
    daysElapsed,
    periodDays: period.days,
    recentCents: recent && read(recent.byCategory),
    recentDays: recent?.days ?? 0,
    todayCents: recent ? read(recent.today) : 0,
    scheduledCents: recent ? read(recent.scheduled) : 0,
  })
}

/** One category's numbers for the period. `carries` holds what rolled over, by category. */
export function categoryRow(
  category: Category,
  net: number,
  position: PeriodPosition,
  settings: Settings,
  carries: Map<string, number>,
): CategoryBudget {
  const { period, daysElapsed } = position
  // Income arrives as negative amounts (money in); show it as a positive number received.
  const asShown = (cents: number) => (category.kind === 'income' ? -cents : cents)
  const spent = asShown(net)
  const { budget, carried } = budgetParts(category, settings, carries)
  const warnAt = category.warnAtPercent ?? settings.defaultWarnAtPercent
  const projected = landsAt(position, spent, (byCategory) =>
    asShown(byCategory.get(category.id) ?? 0),
  )

  let status: BudgetStatus = 'no_budget'
  let pace: Pace | null = null
  let expected: number | null = null
  if (budget !== null) {
    expected = Math.round((Math.max(0, budget) * daysElapsed) / period.days)
    status = category.kind === 'expense' ? statusOf(spent, budget, warnAt) : 'ok'
    if (category.kind === 'expense' && category.trackPace) {
      pace = paceOf(spent, expected, Math.max(0, budget), settings.paceTolerancePercent / 100)
    }
  }

  return {
    categoryId: category.id,
    name: category.name,
    color: category.color,
    icon: category.icon,
    kind: category.kind as 'expense' | 'income',
    group: category.group,
    budgetCents: budget,
    rollover: category.rollover,
    carriedCents: carried,
    spentCents: spent,
    leftCents: budget === null ? null : budget - spent,
    percentUsed: percentUsed(spent, budget),
    warnAtPercent: warnAt,
    status,
    expectedByNowCents: expected,
    pace,
    projectedCents: projected,
  }
}

/** The one alert a category raises, if any: over beats warning beats pace. */
export function alertFor(
  row: CategoryBudget,
  isCurrent: boolean,
  settings: Settings,
): BudgetAlert | null {
  const money = (cents: number) => formatCents(cents, settings.currency, settings.locale)
  const { categoryId, name, spentCents: spent, budgetCents: budget } = row
  if (row.kind !== 'expense' || budget === null) return null
  if (row.status === 'over') {
    // An overspend rolled over can leave less than nothing to spend; "of -$50" reads badly.
    const detail =
      budget < 0
        ? `counting ${money(-row.carriedCents!)} overspent in earlier periods`
        : `${money(spent)} of ${money(budget)}`
    return {
      categoryId,
      level: 'over',
      message: `${name} is over budget by ${money(spent - budget)} (${detail}).`,
    }
  }
  if (row.status === 'warning') {
    return {
      categoryId,
      level: 'warning',
      message: `${name} has used ${row.percentUsed}% of its budget, with ${money(budget - spent)} left.`,
    }
  }
  if (isCurrent && row.pace === 'over' && row.projectedCents > budget) {
    return {
      categoryId,
      level: 'pace',
      message: `${name} is spending ahead of pace and would reach ${money(row.projectedCents)} of ${money(budget)} by the end of the period.`,
    }
  }
  return null
}
