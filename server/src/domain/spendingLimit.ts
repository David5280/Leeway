// The one spending limit: what everyday spending is held to until the money
// starts again, and how it is going. While a paycheck plan is kept that is
// the plan's spending money, its essentials and fun money until payday
// (playbook/planSpending.ts); before one is, it is what the budgets hold less
// what goals set aside, for the budget period. Every screen and summary that
// says how far over or how much is left in all reads it here, so two limits
// never sit side by side. A category's own budget is still its own.
//
// What is left is the same figure what can be spent now starts from
// (spendable.ts), before it is held to the cash in checking.

import type { Db } from '../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../lib/dates.js'
import { billCategoryIds } from './bills.js'
import { everydayByCategory, everydaySpentCents, type CategoryTotal } from './budget.js'
import { budgetSummary, currentPeriod, recentSpending } from './budgetReport.js'
import { hasBudget, listCategories, type Category } from './categories.js'
import { categoryTotalsByRange } from './categoryTotals.js'
import { partsOf, type LimitPart } from './limitParts.js'
import { readPlanSpending } from './playbook/planSpending.js'
import type { PlanSpent } from './playbook/progressFacts.js'
import { windowsThrough, type Window } from './playbook/window.js'
import { projectSpending, scheduledBefore, type RecentSpending } from './projection.js'
import { historyReader, type HistoryReader } from './recurring.js'
import type { Settings } from './settings.js'

/** Which limit it is: the paycheck plan's spending money, or the budgets before a plan is kept. */
export type LimitBy = 'plan' | 'budget'

export interface SpendingLimit {
  by: LimitBy
  start: IsoDate
  /** The last day it covers. */
  end: IsoDate
  days: number
  limitCents: number
  spentCents: number
  /** The limit less what was spent: below zero once past it. */
  leftCents: number
  /** What will be spent by the end at the last four weeks' rate, repeating charges on their own dates. */
  projectedCents: number
  /** What was spent by the end of each day so far; the last is spentCents. */
  cumulative: { date: IsoDate; cents: number }[]
  /** Where it went, the most first; a category refunds brought to nothing is left out. */
  parts: LimitPart[]
}

/** What was spent by the end of one day, in all and by category. */
export type SpentSoFar = Pick<PlanSpent, 'spentCents' | 'byCategory'>

/** Everyday spending against its limit, day by day, as the plan or the budgets read it. */
export interface Spending extends Pick<SpendingLimit, 'by' | 'limitCents' | 'projectedCents'> {
  /** The days it covers; the end is exclusive. */
  window: Window
  /** What was spent by the end of each day, the window's first through today. */
  byDay: SpentSoFar[]
}

/** The limit from its spending by day and by category. Pure. */
export function limitOf(
  { by, window, limitCents, projectedCents, byDay }: Spending,
  categories: ReadonlyMap<string, Pick<Category, 'name' | 'color'>>,
): SpendingLimit {
  const { spentCents, byCategory } = byDay.at(-1) ?? { spentCents: 0, byCategory: new Map() }
  return {
    by,
    start: window.start,
    end: addDays(window.end, -1),
    days: daysBetween(window.start, window.end),
    limitCents,
    spentCents,
    leftCents: limitCents - spentCents,
    projectedCents,
    cumulative: byDay.map((day, i) => ({ date: addDays(window.start, i), cents: day.spentCents })),
    parts: partsOf(byCategory, categories),
  }
}

type Totals = Pick<CategoryTotal, 'categoryId' | 'amountCents'>[]

/**
 * The repeating charges still to come before `end`, less the bills the plan
 * pays on lines of their own. Pure.
 */
export function chargesAhead(
  recent: Pick<RecentSpending, 'scheduled'>,
  end: IsoDate,
  paidApart: Totals,
): Totals {
  const ahead = scheduledBefore(recent.scheduled, end)
  for (const { categoryId, amountCents } of paidApart) {
    const cents = ahead.get(categoryId)
    // Only what was expected there: a bill never seen to repeat was not in it.
    if (cents !== undefined) ahead.set(categoryId, Math.max(0, cents - amountCents))
  }
  return [...ahead].map(([categoryId, amountCents]) => ({ categoryId, amountCents }))
}

/** What the reads below share: the categories, those bills are filed under, and the history. */
interface Source {
  db: Db
  settings: Settings
  now: Date
  today: IsoDate
  categories: Category[]
  bills: ReadonlySet<string>
  history: HistoryReader
}

/** The kept paycheck plan as the limit; null while none is kept. */
async function planSpending(source: Source): Promise<Spending | null> {
  const { db, settings, today, categories, bills, history } = source
  const plan = await readPlanSpending(db, settings, today)
  if (!plan) return null
  const { window, limitCents, spent, billsAhead } = plan
  const everyday = (totals: Totals) => everydaySpentCents(categories, totals, bills)
  const recent = await recentSpending(db, settings, today, history)
  const { spentCents } = spent.at(-1)!
  return {
    by: 'plan',
    window,
    limitCents,
    projectedCents: projectSpending({
      spentCents,
      daysElapsed: spent.length,
      periodDays: daysBetween(window.start, window.end),
      recentCents: recent && everyday(recent.totals),
      recentDays: recent?.days ?? 0,
      todayCents: recent ? everyday(recent.today) : 0,
      scheduledCents: recent ? everyday(chargesAhead(recent, window.end, billsAhead)) : 0,
    }),
    byDay: spent,
  }
}

/** The budgets as the limit, before a paycheck plan is kept; null when nothing is budgeted. */
async function budgetSpending(source: Source): Promise<Spending | null> {
  const { db, settings, now, today, categories, bills, history } = source
  if (!categories.some(hasBudget)) return null
  const { totals } = await budgetSummary(db, settings, now, 0, history)
  const { period } = currentPeriod(settings, now)
  const windows = windowsThrough(period.start, today)
  const totalsByDay = await categoryTotalsByRange(db, windows, settings.includePending)
  return {
    by: 'budget',
    window: period,
    limitCents: totals.budgetedCents - totals.setAsideCents,
    projectedCents: totals.projectedEverydayCents,
    byDay: totalsByDay.map((day) => ({
      spentCents: everydaySpentCents(categories, day, bills),
      byCategory: everydayByCategory(categories, day, bills),
    })),
  }
}

/** Spending against the limit as of now; null with neither a paycheck plan nor a budget. */
export async function readSpending(
  db: Db,
  settings: Settings,
  now: Date,
  history?: HistoryReader,
): Promise<Spending | null> {
  const { today } = currentPeriod(settings, now)
  const source: Source = {
    db,
    settings,
    now,
    today,
    categories: await listCategories(db),
    bills: await billCategoryIds(db),
    history: history ?? historyReader(db, today),
  }
  return (await planSpending(source)) ?? (await budgetSpending(source))
}

/** The spending limit as of now; null with neither a paycheck plan nor a budget. */
export async function readSpendingLimit(
  db: Db,
  settings: Settings,
  now: Date,
  history?: HistoryReader,
): Promise<SpendingLimit | null> {
  const spending = await readSpending(db, settings, now, history)
  if (!spending) return null
  const categories = await listCategories(db)
  return limitOf(spending, new Map(categories.map((category) => [category.id, category])))
}
