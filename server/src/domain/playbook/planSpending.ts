// The paycheck plan's spending money, day by day: what the kept split leaves
// for essentials and fun money until payday, and what was spent of it by the
// end of each day so far. It counts spending as the split's own progress does
// (planSpentByWindow), so the last day is always the figure Home and the plan
// give. The spending limit every screen shows is this while a plan is kept
// (spendingLimit.ts).

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { listEveryBill } from '../bills.js'
import { readCurrentPay } from '../pay/source.js'
import { planChoice } from '../savings/planSettings.js'
import type { Settings } from '../settings.js'
import { readCurrentKeptSplit } from './keptPlans.js'
import { isSpendingMoney } from './planHold.js'
import { planSpentByWindow, type BillAmount, type PlanSpent } from './progressFacts.js'
import type { PaycheckSplit } from './split.js'
import { windowsThrough, type Window } from './window.js'

export interface PlanSpending {
  /** From payday to the next one. */
  window: Window
  /** Essentials and fun money together: what the plan leaves to spend until payday. */
  limitCents: number
  /** What was spent of it by the end of each day, payday through today. */
  spent: PlanSpent[]
  /** The bills it still has to pay on lines of their own, never spending of this money. */
  billsAhead: BillAmount[]
}

/** What a split leaves to spend: its essentials and fun money together. */
export const spendingMoneyOf = ({ lines }: Pick<PaycheckSplit, 'lines'>): number =>
  lines.filter(isSpendingMoney).reduce((sum, line) => sum + line.amountCents, 0)

/** The plan's spending money day by day; null while no plan is kept for the pay period. */
export async function readPlanSpending(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<PlanSpending | null> {
  const pay = await readCurrentPay(db, settings, today)
  const kept = await readCurrentKeptSplit(db, pay, today, planChoice(settings.savingsPlan))
  if (!kept) return null
  const { periodStart, nextPayday, split } = kept
  const bills = await listEveryBill(db, today)
  return {
    window: { start: periodStart, end: nextPayday },
    limitCents: spendingMoneyOf(split),
    ...(await planSpentByWindow(db, settings, split, bills, windowsThrough(periodStart, today))),
  }
}
