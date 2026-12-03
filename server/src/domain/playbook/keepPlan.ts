// Keeps each pay period's paycheck split once it begins (keptPlans.ts), so
// the plan the owner follows holds still. Run on the notifier's timer and
// after every bank sync, so the plan is kept soon after payday, before most
// of it is paid, whether or not the app is opened. A kept plan that no longer
// stands (keptPlans.ts) is planned again.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { planChoice } from '../savings/planSettings.js'
import type { Settings } from '../settings.js'
import { keepSplit, readKeptSplit } from './keptPlans.js'
import { readPayPeriod, readPlaybook } from './read.js'

/** Keeps the current pay period's split if none that stands is kept yet; true when one was. */
export async function keepPaycheckPlan(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<boolean> {
  // The pay period alone first: cheap, and enough to tell whether one is kept.
  const period = await readPayPeriod(db, settings, today)
  if (!period || (await readKeptSplit(db, period.end, planChoice(settings.savingsPlan)))) {
    return false
  }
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
