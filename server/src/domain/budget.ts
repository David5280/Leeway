// The budget math: spending against budgets, pace, projections, alerts and
// what goals hold back. Pure, no database. One category's numbers are worked
// out in budgetCategory.ts.

import { addDays, daysBetween, type IsoDate } from '../lib/dates.js'
import type { Period } from '../lib/periods.js'
import {
  alertFor,
  categoryRow,
  type BudgetAlert,
  type CategoryBudget,
  type PeriodPosition,
} from './budgetCategory.js'
import type { Category } from './categories.js'
import { countsTowardTotals } from './counted.js'
import { projectSpending, scheduledBefore, type RecentSpending } from './projection.js'
import type { Settings } from './settings.js'

export type { BudgetAlert, BudgetStatus, CategoryBudget, Pace } from './budgetCategory.js'

/** A goal's (or a sinking fund's) share of this period, held back from what is safe to spend. */
export interface SetAside {
  /** The goal's id, or for a sinking fund the fund's. */
  goalId: string
  name: string
  color: string
  amountCents: number
  /** Present only for a sinking fund (sinkingFunds/setAsides.ts). */
  kind?: 'sinking_fund'
}

export interface BudgetSummary {
  period: {
    start: IsoDate
    /** The last day of the period (inclusive). */
    end: IsoDate
    days: number
    daysElapsed: number
    daysLeft: number
    /** The days the room is spread over: the days left counting today. Every "a day" divides by this. */
    daysToSpend: number
    offset: number
  }
  currency: string
  totals: {
    budgetedCents: number
    /** Spending in categories that have a budget. */
    budgetedSpentCents: number
    /** All spending, including categories without a budget and uncategorized. */
    spentCents: number
    /**
     * Spending outside the budgets: categories without one, and what is not
     * sorted yet. Unsorted money in (a paycheck not yet filed as income)
     * takes nothing off it. Bills are not in it (billsSpentCents).
     */
    unbudgetedSpentCents: number
    /** Spending in categories with no budget that tracked bills are filed under (status 'bills'). */
    billsSpentCents: number
    /**
     * What the budgets hold, less all spending but bills. Spending outside
     * them comes out of the same money, so it counts too; a bill with no
     * budget of its own is paid from pay, held by safe to spend, so it does not.
     */
    leftCents: number
    /** What goals hold back this period (see setAsides). */
    setAsideCents: number
    /** Truly safe to spend: what is left in the budgets, minus what goals hold back. */
    leewayCents: number
    incomeCents: number
    uncategorizedCents: number
    uncategorizedCount: number
    /** What can be spent per remaining day without going over; null outside the current period. */
    safePerDayCents: number | null
    /** All spending at the end of the period: spent so far plus the recent daily rate (projection.ts). */
    projectedCents: number
    /**
     * Where spending in budgeted categories is heading, to compare with
     * budgetedCents: flexible categories at their recent daily rate, fixed ones
     * at their budget (a bill lands once) or what is already spent, if more.
     */
    projectedBudgetedCents: number
  }
  categories: CategoryBudget[]
  /** Goals set aside from the budget, and their share of this period. */
  setAsides: SetAside[]
  alerts: BudgetAlert[]
}

/** Net amount per category over a date range, ignoring transfers. */
export interface CategoryTotal {
  categoryId: string | null
  amountCents: number
  count: number
}

function daysElapsedIn(period: Period, today: IsoDate): number {
  if (today < period.start) return 0
  if (today >= period.end) return period.days
  return daysBetween(period.start, today) + 1
}

const ALERT_ORDER: BudgetAlert['level'][] = ['over', 'warning', 'pace']

/**
 * The budget math, kept pure (no database) so it is easy to test: given the
 * categories, what was spent in each, and where today falls in the period.
 * `carries` is what each rollover category brings in from earlier periods,
 * and `setAsides` what goals hold back; both are empty when not given.
 * `recent` is the last few weeks of spending that projections run on;
 * without it they use this period's own daily rate.
 */
export function computeBudget(input: {
  categories: Category[]
  totals: CategoryTotal[]
  period: Period
  offset: number
  today: IsoDate
  settings: Settings
  carries?: Map<string, number>
  setAsides?: SetAside[]
  recent?: RecentSpending | null
  /** Categories tracked bills are filed under (kind bill). */
  billCategories?: ReadonlySet<string>
}): BudgetSummary {
  const { categories, totals, period, today, settings } = input
  const setAsides = input.setAsides ?? []
  const recent = input.recent ?? null
  const position: PeriodPosition = {
    period,
    daysElapsed: daysElapsedIn(period, today),
    isCurrent: today >= period.start && today < period.end,
    recent: recent && {
      days: recent.days,
      byCategory: new Map(recent.totals.map((t) => [t.categoryId, t.amountCents])),
      scheduled: scheduledBefore(recent.scheduled, period.end),
    },
  }
  const { daysElapsed, isCurrent } = position
  const byCategory = new Map(totals.map((t) => [t.categoryId, t]))

  const rows = categories
    .filter((category) => countsTowardTotals(category.kind))
    .map((category) =>
      categoryRow(
        category,
        byCategory.get(category.id)?.amountCents ?? 0,
        position,
        settings,
        input.carries ?? new Map(),
      ),
    )
    .map((row) => asBills(row, input.billCategories))
  const alerts = rows
    .map((row) => alertFor(row, isCurrent, settings))
    .filter((alert) => alert !== null)
    .sort((a, b) => ALERT_ORDER.indexOf(a.level) - ALERT_ORDER.indexOf(b.level))

  const expenses = rows.filter((r) => r.kind === 'expense')
  const budgeted = expenses.filter((r) => r.budgetCents !== null)
  const budgetedCents = sum(budgeted.map((r) => r.budgetCents!))
  const budgetedSpentCents = sum(budgeted.map((r) => r.spentCents))
  const projectedBudgetedCents = sum(
    budgeted.map((r) =>
      isCurrent && r.pace === null ? Math.max(r.spentCents, r.budgetCents!) : r.projectedCents,
    ),
  )
  const uncategorized = byCategory.get(null)
  const uncategorizedCents = uncategorized?.amountCents ?? 0
  const spentCents = sum(expenses.map((r) => r.spentCents)) + uncategorizedCents
  const unbudgetedSpentCents =
    sum(expenses.filter((r) => r.status === 'no_budget').map((r) => r.spentCents)) +
    Math.max(0, uncategorizedCents)
  const billsSpentCents = sum(expenses.filter((r) => r.status === 'bills').map((r) => r.spentCents))
  const leftCents = budgetedCents - everydaySpentCents(categories, totals, input.billCategories)
  const setAsideCents = sum(setAsides.map((s) => s.amountCents))
  const leewayCents = leftCents - setAsideCents
  const daysLeft = period.days - daysElapsed
  // Today still counts as a day you can spend, so divide by the days left including today.
  const spendableDays = daysLeft + 1

  return {
    period: {
      start: period.start,
      end: addDays(period.end, -1),
      days: period.days,
      daysElapsed,
      daysLeft,
      daysToSpend: spendableDays,
      offset: input.offset,
    },
    currency: settings.currency,
    totals: {
      budgetedCents,
      budgetedSpentCents,
      spentCents,
      unbudgetedSpentCents,
      billsSpentCents,
      leftCents,
      setAsideCents,
      leewayCents,
      incomeCents: sum(rows.filter((r) => r.kind === 'income').map((r) => r.spentCents)),
      uncategorizedCents,
      uncategorizedCount: uncategorized?.count ?? 0,
      safePerDayCents: isCurrent ? Math.max(0, Math.floor(leewayCents / spendableDays)) : null,
      projectedCents: isCurrent
        ? projectSpending({
            spentCents,
            daysElapsed,
            periodDays: period.days,
            recentCents: position.recent && spendingIn(position.recent.byCategory, rows),
            recentDays: recent?.days ?? 0,
            scheduledCents: position.recent ? spendingIn(position.recent.scheduled, rows) : 0,
          })
        : spentCents,
      projectedBudgetedCents,
    },
    categories: rows,
    setAsides,
    alerts,
  }
}

/**
 * Whether a category's spending is held apart as bills: an expense category
 * with no budget that a tracked bill is filed under. Safe to spend already
 * holds back bills, so the budget's room leaves them out.
 */
export const isBillsCategory = (
  category: Pick<Category, 'id' | 'kind' | 'budgetCents'>,
  bills: ReadonlySet<string>,
): boolean => category.kind === 'expense' && category.budgetCents === null && bills.has(category.id)

/**
 * Everyday spending in a set of totals: what the budget's room is spent by,
 * and what the paycheck split's spending lines follow (playbook/progressFacts.ts).
 * Every expense category counts, with a budget or without, except bills
 * (isBillsCategory); unsorted spending counts once it outweighs its refunds.
 */
export function everydaySpentCents(
  categories: Pick<Category, 'id' | 'kind' | 'budgetCents'>[],
  totals: Pick<CategoryTotal, 'categoryId' | 'amountCents'>[],
  bills: ReadonlySet<string> = new Set(),
): number {
  const byCategory = new Map(totals.map((total) => [total.categoryId, total.amountCents]))
  const everyday = categories.filter((c) => c.kind === 'expense' && !isBillsCategory(c, bills))
  const sortedCents = sum(everyday.map((category) => byCategory.get(category.id) ?? 0))
  return sortedCents + Math.max(0, byCategory.get(null) ?? 0)
}

/** A category with no budget reads as bills when a tracked bill is filed under it. */
function asBills(row: CategoryBudget, bills: ReadonlySet<string> = new Set()): CategoryBudget {
  const category = { id: row.categoryId, kind: row.kind, budgetCents: row.budgetCents }
  return isBillsCategory(category, bills) ? { ...row, status: 'bills' } : row
}

/** Spending in amounts by category, counted as spentCents is: expense categories plus uncategorized. */
function spendingIn(byCategory: Map<string | null, number>, rows: CategoryBudget[]): number {
  const expenses = new Set(rows.filter((r) => r.kind === 'expense').map((r) => r.categoryId))
  return sum(
    [...byCategory]
      .filter(([categoryId]) => categoryId === null || expenses.has(categoryId))
      .map(([, cents]) => cents),
  )
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
