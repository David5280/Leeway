// Payday history: where each paycheck went, one pay period at a time. Each
// period runs from a payday up to the next; the one still running counts up
// to today. A period shows money in and spending (for a chart across
// periods) and, opened, spending by category, what was put away, how far
// cards and loans came down, and the paycheck split kept for it with how
// far each step got. Read only: nothing here moves money.

import type { Db } from '../../db/pool.js'
import { addDays, type IsoDate } from '../../lib/dates.js'
import { listAccounts } from '../accounts.js'
import type { CategoryTotal } from '../budget.js'
import { listCategories, type Category } from '../categories.js'
import { sumTotals } from '../categoryTotals.js'
import { spendingByRange } from '../monthlyTotals.js'
import { readCurrentPay } from '../pay/source.js'
import type { Settings } from '../settings.js'
import { readKeptSplit } from './keptPlans.js'
import { trackSplit, type TrackedSplit } from './progress.js'
import {
  ids,
  paidDownBetween,
  putByAccountIds,
  readProgressFacts,
  readWindow,
  savedBetween,
} from './progressFacts.js'
import { readPaySchedule, type PaySchedule } from './payPeriod.js'
import { moneyInWindow, paydaysBetween, type Window } from './window.js'

/** How many pay periods the history keeps: half a year of biweekly pay. */
export const HISTORY_PERIODS = 13

/** How far back paydays are looked for: enough for every period kept, monthly pay included. */
const LOOKBACK_DAYS = 400

/** Far enough ahead that the next payday always falls in it, a monthly one included. */
const LOOKAHEAD_DAYS = 45

/** One pay period, from a payday up to the next (`end`, not included). */
export interface PayPeriodTotals extends Window {
  /** The period still running, so its figures are only so far. */
  current: boolean
  /** Money filed as income: paychecks, and anything else filed that way. */
  incomeCents: number
  /** Spending, as a month's totals count it: card payments never, the purchases always. */
  spentCents: number
}

/** A category's spending in a pay period. */
export interface PeriodCategory {
  categoryId: string | null
  name: string
  /** The category's color; null for money out not yet filed. */
  color: string | null
  cents: number
}

/** One pay period opened: where its money went. */
export interface PayPeriodDetail extends PayPeriodTotals {
  /** Spending by category, the most first; money out not yet filed is one row at the end. */
  categories: PeriodCategory[]
  /** Moved into savings and investment accounts, less moved out of them. */
  savedCents: number
  /** How far cards and loans came down in all: payments less new charges. */
  paidDownCents: number
  /** The split kept when the period began, with how far each step got; null before one was kept. */
  split: TrackedSplit | null
}

export interface PaycheckHistory {
  /** The pay periods, newest first, the one still running leading; empty while no pay is known. */
  periods: PayPeriodTotals[]
  /** The period asked for, or the newest; null when there is none. */
  period: PayPeriodDetail | null
}

/** Pay periods from consecutive paydays, newest first, starting on or before today. */
export function periodsOf(paydays: IsoDate[], today: IsoDate): Window[] {
  const periods: Window[] = []
  for (let i = paydays.length - 2; i >= 0 && periods.length < HISTORY_PERIODS; i--) {
    if (paydays[i]! <= today) periods.push({ start: paydays[i]!, end: paydays[i + 1]! })
  }
  return periods
}

/** The pay periods up to the one still running, newest first, on the owner's pay schedule. */
export function recentPeriods(pay: PaySchedule, today: IsoDate): Window[] {
  const from = addDays(today, -LOOKBACK_DAYS)
  const to = addDays(today, LOOKAHEAD_DAYS)
  return periodsOf(paydaysBetween(pay.schedule, from, to, pay.given), today)
}

/**
 * Each category's spending from its totals, the most first. A category whose
 * refunds outran its spending gets no row, though spending still nets it in.
 * Money out not yet filed is counted with spending but has no category's
 * total (its total nets against unfiled money in), so it is what spending
 * holds beyond every expense category's net, as one row.
 */
export function categoriesOf(
  categories: Category[],
  totals: CategoryTotal[],
  spentCents: number,
): PeriodCategory[] {
  const byId = new Map(categories.map((category) => [category.id, category]))
  let filedCents = 0
  const rows = totals.flatMap((total): PeriodCategory[] => {
    const category = total.categoryId === null ? undefined : byId.get(total.categoryId)
    if (category?.kind !== 'expense') return []
    filedCents += total.amountCents
    if (total.amountCents <= 0) return []
    const { id, name, color } = category
    return [{ categoryId: id, name, color, cents: total.amountCents }]
  })
  rows.sort((a, b) => b.cents - a.cents)
  const rest = spentCents - filedCents
  if (rest <= 0) return rows
  return [...rows, { categoryId: null, name: 'Not sorted yet', color: null, cents: rest }]
}

/** One period opened: its spending by category, savings, paydown and kept split. */
async function readDetail(
  db: Db,
  settings: Settings,
  period: PayPeriodTotals,
  totals: CategoryTotal[],
  categories: Category[],
  today: IsoDate,
): Promise<PayPeriodDetail> {
  const window = readWindow(period, today)
  // One at a time: db may be a transaction's client, which runs one query at once.
  const accounts = await listAccounts(db, false)
  const owing = accounts.filter((account) => account.type === 'credit' || account.type === 'loan')
  const paidDown = await paidDownBetween(db, ids(owing), window)
  const saving = await putByAccountIds(db, settings, today, accounts)
  const pay = await readCurrentPay(db, settings, today)
  const kept = await readKeptSplit(db, pay, period.start, null)
  const split =
    kept &&
    trackSplit(
      kept,
      { periodStart: period.start, nextPayday: period.end },
      await readProgressFacts(db, settings, kept, period, today),
    )
  return {
    ...period,
    categories: categoriesOf(categories, totals, period.spentCents),
    savedCents: await savedBetween(db, saving, window),
    paidDownCents: [...paidDown.values()].reduce((sum, cents) => sum + cents, 0),
    split,
  }
}

/** The pay periods so far, and the one starting on `start` (the newest by default) opened. */
export async function readPaycheckHistory(
  db: Db,
  settings: Settings,
  today: IsoDate,
  start: IsoDate | null = null,
): Promise<PaycheckHistory> {
  const pay = await readPaySchedule(db, settings, today)
  if (!pay) return { periods: [], period: null }
  const windows = recentPeriods(pay, today)
  if (windows.length === 0) return { periods: [], period: null }
  // spendingByRange reads its ranges oldest first, so they go in reversed and come back newest first.
  // Pending purchases count as the spending limit counts them, so this paycheck reads one way.
  const byRange = async (ranges: Window[]) => {
    const oldestFirst = ranges.map((range) => readWindow(range, today)).reverse()
    return (await spendingByRange(db, oldestFirst, settings.includePending)).reverse()
  }
  const spending = await byRange(windows)
  // Money in by the days paychecks landed, so one paid a day early counts in its own period.
  const moneyIn = await byRange(windows.map((window) => moneyInWindow(window, pay.landed)))
  const categories = await listCategories(db)
  const periods = windows.map((window, i): PayPeriodTotals => {
    const { spentCents } = spending[i]!
    const { incomeCents } = sumTotals(categories, moneyIn[i]!.totals)
    return { ...window, current: window.end > today, incomeCents, spentCents }
  })
  const index = start === null ? 0 : periods.findIndex((period) => period.start === start)
  const chosen = periods[index]
  const period =
    chosen && (await readDetail(db, settings, chosen, spending[index]!.totals, categories, today))
  return { periods, period: period ?? null }
}
