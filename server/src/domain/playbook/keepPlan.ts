// Keeps each pay period's paycheck split once it begins (keptPlans.ts), so
// the plan the owner follows holds still. Run on the notifier's timer and
// after every bank sync, so the plan is kept soon after payday, before most
// of it is paid, whether or not the app is opened. A kept plan that no longer
// stands (keptPlans.ts), such as one made before a bill due this pay period
// was added, is planned again.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { listBills } from '../bills.js'
import { readBillsFromCash } from '../cardBills.js'
import { planChoice } from '../savings/planSettings.js'
import type { Settings } from '../settings.js'
import { keepSplit, readKept, stands } from './keptPlans.js'
import { periodBills } from './plan.js'
import { readPayPeriod } from './payPeriod.js'
import { readPlaybook } from './read.js'
import { splitBills } from './splitFacts.js'

/** Whether a split kept for the pay period starting then still stands, read cheaply. */
async function keptStands(
  db: Db,
  settings: Settings,
  periodStart: IsoDate,
  today: IsoDate,
): Promise<boolean> {
  const kept = await readKept(db, periodStart)
  if (!kept) return false
  // The same bills the plan counts (read.ts), so a kept split compares like for like.
  const fromCash = await readBillsFromCash(db, await listBills(db, today))
  const bills = periodBills(fromCash, periodStart, kept.nextPayday, today)
  return stands(kept.split, planChoice(settings.savingsPlan), splitBills(bills))
}

/** Keeps the current pay period's split if none that stands is kept yet; true when one was. */
export async function keepPaycheckPlan(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<boolean> {
  // The pay period, the kept split and its bills first: a few reads, and
  // enough to tell whether there is anything to keep.
  const period = await readPayPeriod(db, settings, today)
  if (!period || (await keptStands(db, settings, period.end, today))) return false
  const { split } = await readPlaybook(db, settings, today, now)
  if (!split) return false
  // Kept as planned: progress is worked out fresh on every read.
  const { periodStart, nextPayday, lines, ...rest } = split
  const planned = {
    ...rest,
    lines: lines.map(({ doneCents: _done, done: _isDone, ...line }) => line),
  }
  await keepSplit(db, { periodStart, nextPayday }, planned)
  return true
}
