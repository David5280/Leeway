// The paycheck plan's spending money, day by day: what the kept split plans
// for essentials and fun money until payday, and what was spent of it by the
// end of each day so far. It counts spending as the split's own progress does
// (planSpentByWindow), so the last day is always the figure Home and the plan
// give.

import type { Db } from '../../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../../lib/dates.js'
import { listBills } from '../bills.js'
import { readCurrentPay } from '../pay/source.js'
import { planChoice } from '../savings/planSettings.js'
import type { Settings } from '../settings.js'
import { readCurrentKeptSplit } from './keptPlans.js'
import { isSpendingMoney } from './planHold.js'
import { planSpentByWindow } from './progressFacts.js'

export interface PlanSpending {
  /** The payday the plan began on. */
  start: IsoDate
  /** The last day before the next payday. */
  end: IsoDate
  days: number
  /** Essentials and fun money together: what the plan leaves to spend until payday. */
  plannedCents: number
  /** What was spent of it by the end of each day, payday through today. */
  cumulative: { date: IsoDate; cents: number }[]
}

/** The plan's spending money day by day; null while no plan is kept for the pay period. */
export async function readPlanSpending(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<PlanSpending | null> {
  const pay = await readCurrentPay(db, settings, today)
  const kept = await readCurrentKeptSplit(db, pay, today, planChoice(settings.savingsPlan))
  if (!kept) return null
  const { periodStart: start, nextPayday, split } = kept
  const dates = Array.from({ length: daysBetween(start, today) + 1 }, (_, i) => addDays(start, i))
  // Each day's window runs from payday, so refunds net out just as they do in the total.
  const windows = dates.map((date) => ({ start, end: addDays(date, 1) }))
  const spent = await planSpentByWindow(db, settings, split, await listBills(db, today), windows)
  return {
    start,
    end: addDays(nextPayday, -1),
    days: daysBetween(start, nextPayday),
    plannedCents: split.lines
      .filter(isSpendingMoney)
      .reduce((sum, line) => sum + line.amountCents, 0),
    cumulative: dates.map((date, i) => ({ date, cents: spent[i]!.spentCents })),
  }
}
