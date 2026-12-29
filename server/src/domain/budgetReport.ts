// The budget from stored data: loads what computeBudget needs from the database.

import type { Db } from '../db/pool.js'
import { addDays, todayIn, type IsoDate } from '../lib/dates.js'
import { periodContaining, shiftPeriod, type Period } from '../lib/periods.js'
import { computeBudget, type BudgetSummary, type CategoryTotal, type SetAside } from './budget.js'
import { listCategories, type Category } from './categories.js'
import { accountMasks } from './accounts.js'
import { billCategoryIds, listBills } from './bills.js'
import { readCancelled } from './cancelled.js'
import {
  categoryTotals,
  categoryTotalsByRange,
  sumTotals,
  type DateRange,
} from './categoryTotals.js'
import { goalReading } from './goalProgress.js'
import { cycleStarts, withCycleRollover } from './lumpyCharges.js'
import { readCurrentPay } from './pay/source.js'
import { moneyInWindow } from './playbook/window.js'
import { listGoals } from './goals.js'
import { paysBill } from './paysBill.js'
import { billCharge, recentDays, usualOf, usualTotals, type RecentSpending } from './projection.js'
import {
  findSeries,
  historyReader,
  type HistoryReader,
  type StoredTransaction,
} from './recurring.js'
import { rolloverCarries } from './rollover.js'
import { fundSetAsides } from './sinkingFunds/setAsides.js'
import { periodConfig, type Settings } from './settings.js'
import { readSpendingHistory } from './spendingHistory.js'

/**
 * Today in the owner's time zone, and the budget period `offset` periods from
 * the one holding it (0 is the current period, -1 the one before).
 */
export function currentPeriod(
  settings: Settings,
  now: Date,
  offset = 0,
): { period: Period; today: IsoDate } {
  const today = todayIn(settings.timeZone, now)
  const config = periodConfig(settings)
  return { period: shiftPeriod(periodContaining(today, config), offset, config), today }
}

/**
 * What goals set aside from the budget (a trip budget's among them) and
 * sinking funds hold back this period: one list, so safe to spend counts
 * each once. Only the current period holds anything: a share of an earlier
 * one is not kept.
 */
export async function setAsides(db: Db, settings: Settings, today: IsoDate): Promise<SetAside[]> {
  const goals = await listGoals(db, goalReading(settings, today))
  const held = goals
    .filter((goal) => goal.heldBackCents > 0)
    .map((goal) => ({
      goalId: goal.id,
      name: goal.name,
      color: goal.color,
      amountCents: goal.heldBackCents,
    }))
  return [...held, ...(await fundSetAsides(db, settings, today))]
}

/**
 * Spending per category over the recent days, the rate projections run on,
 * with repeating charges kept on their schedule instead and what is not usual
 * left out (projection.ts, usualSpending.ts), and with it whatever the owner
 * cancelled (cancelled.ts), as neither comes again. A tracked bill comes on
 * its own due date, so its payments leave the rate too (paysBill.ts), and
 * a series they make is not counted beside it. A shorter history uses the
 * days it has, from the first transaction that counts; with none yet there is
 * nothing to go on (null).
 */
export async function recentSpending(
  db: Db,
  settings: Settings,
  today: IsoDate,
  readHistory?: HistoryReader,
): Promise<RecentSpending | null> {
  const [past, cancelled, bills] = await Promise.all([
    readSpendingHistory(db, settings, today, readHistory),
    readCancelled(db),
    listBills(db, today),
  ])
  if (past === null) return null
  const ranges = recentDays(today, past.first)
  const soFar = { start: today, end: addDays(today, 1) }
  const pays = (charge: StoredTransaction) => paysBill(charge, bills, past.masks)
  const apart = past.found.filter(({ series, last }) => cancelled.has(series.key) || pays(last))
  const found = past.found.filter((one) => !apart.includes(one))
  const over = [
    ...past.oneOffs,
    ...apart.flatMap(({ charges }) => charges),
    ...past.everyday.filter((charge) => charge.date >= ranges[0]!.start && pays(charge)),
  ]
  const [ofToday = [], ...totals] = await categoryTotalsByRange(
    db,
    [soFar, ...ranges],
    settings.includePending,
  )
  const usual = usualOf(totals, found, over, ranges)
  return {
    ...usual,
    scheduled: [...usual.scheduled, ...bills.map(billCharge)],
    today: usualTotals([ofToday], found, over, [soFar]),
  }
}

/**
 * Totals for each income category from `moneyIn`, every other one from
 * `totals`: what a budget period's rows read when its paychecks are counted
 * over other days than its spending. Pure.
 */
export function withMoneyIn(
  totals: CategoryTotal[],
  moneyIn: CategoryTotal[],
  categories: Pick<Category, 'id' | 'kind'>[],
): CategoryTotal[] {
  const income = new Set(categories.filter((c) => c.kind === 'income').map((c) => c.id))
  const isIncome = (total: CategoryTotal) =>
    total.categoryId !== null && income.has(total.categoryId)
  return [...totals.filter((total) => !isIncome(total)), ...moneyIn.filter(isIncome)]
}

/**
 * The days each period's pay counts: in a paycheck period, from the day its
 * paycheck landed to the day the next one did (moneyInWindow), so one paid a
 * day early counts in the period it pays for; otherwise the period's own days.
 */
export async function payWindows(
  db: Db,
  settings: Settings,
  periods: DateRange[],
  today: IsoDate,
): Promise<DateRange[]> {
  if (periodConfig(settings).kind !== 'paycheck') return periods
  const pay = await readCurrentPay(db, settings, today)
  const landed = pay.employer?.projection.paydays ?? []
  return periods.map((period) => moneyInWindow(period, landed))
}

/**
 * A period's totals by category. In a paycheck period, pay counts from the
 * day its paycheck landed (moneyInWindow), so one paid a day early, as one
 * was before Thanksgiving, counts in the period it pays for, never the one
 * before. Spending keeps the period's own days.
 */
async function periodTotals(
  db: Db,
  settings: Settings,
  period: Period,
  categories: Category[],
  today: IsoDate,
): Promise<CategoryTotal[]> {
  const totals = await categoryTotals(db, period.start, period.end, settings.includePending)
  const [window = period] = await payWindows(db, settings, [period], today)
  if (window.start === period.start && window.end === period.end) return totals
  const moneyIn = await categoryTotals(db, window.start, window.end, settings.includePending)
  return withMoneyIn(totals, moneyIn, categories)
}

/**
 * The categories as every budget figure reads them, for a window starting on
 * `start`: one holding a quarterly or yearly charge carries its unused
 * budget from where its charges start building again (lumpyCharges.ts).
 */
export async function budgetCategories(
  db: Db,
  settings: Settings,
  start: IsoDate,
  today: IsoDate,
  readHistory: HistoryReader = historyReader(db, today),
): Promise<Category[]> {
  // One at a time: the payday playbook reads this inside a transaction.
  const categories = await listCategories(db)
  const found = findSeries(await readHistory(), today, await accountMasks(db))
  return withCycleRollover(categories, cycleStarts(found, start, periodConfig(settings)))
}

/** The budget for one period, as computeBudget works it out from stored data. */
export async function budgetSummary(
  db: Db,
  settings: Settings,
  now: Date,
  offset = 0,
  history?: HistoryReader,
): Promise<BudgetSummary> {
  const { period, today } = currentPeriod(settings, now, offset)
  const readHistory = history ?? historyReader(db, today)
  const categories = await budgetCategories(db, settings, period.start, today, readHistory)
  // Only the current period holds anything back or has days left to project.
  const [totals, carries, held, recent, billCategories] = await Promise.all([
    periodTotals(db, settings, period, categories, today),
    rolloverCarries(db, categories, period, periodConfig(settings), settings.includePending),
    offset === 0 ? setAsides(db, settings, today) : [],
    offset === 0 ? recentSpending(db, settings, today, readHistory) : null,
    billCategoryIds(db),
  ])
  return computeBudget({
    categories,
    totals,
    period,
    offset,
    today,
    settings,
    carries,
    setAsides: held,
    recent,
    billCategories,
  })
}

export interface BudgetReport extends BudgetSummary {
  /** The period before, for "more than this point last month" comparisons. */
  previous: {
    spentCents: number
    spentToDateCents: number
    /**
     * Each category's amount the same number of days into the period before,
     * read as its row's spentCents is: spending for an expense, money
     * received for income. Categories with none are left out.
     */
    categories: { categoryId: string; spentToDateCents: number }[]
  }
}

/** Each category's total, read as a budget row reads it: money received is positive for income. */
function byCategory(
  categories: Category[],
  totals: CategoryTotal[],
): BudgetReport['previous']['categories'] {
  const kinds = new Map(categories.map((c) => [c.id, c.kind]))
  return totals.flatMap(({ categoryId, amountCents }) => {
    if (categoryId === null) return []
    const received = kinds.get(categoryId) === 'income'
    return [{ categoryId, spentToDateCents: received ? -amountCents : amountCents }]
  })
}

/** The budget plus how the previous period looked at the same point. */
export async function budgetReport(
  db: Db,
  settings: Settings,
  now: Date,
  offset = 0,
  history?: HistoryReader,
): Promise<BudgetReport> {
  const summary = await budgetSummary(db, settings, now, offset, history)
  const config = periodConfig(settings)
  const { period } = currentPeriod(settings, now, offset)
  const previous = shiftPeriod(period, -1, config)
  const toDateEnd = addDays(previous.start, Math.min(summary.period.daysElapsed, previous.days))
  const [categories, [full = [], toDate = []]] = await Promise.all([
    listCategories(db),
    // The whole previous period, and the same number of days into it as this one.
    categoryTotalsByRange(
      db,
      [previous, { start: previous.start, end: toDateEnd }],
      settings.includePending,
    ),
  ])
  return {
    ...summary,
    previous: {
      spentCents: sumTotals(categories, full).spentCents,
      spentToDateCents: sumTotals(categories, toDate).spentCents,
      categories: byCategory(categories, toDate),
    },
  }
}
