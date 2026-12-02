// Keeps each pay period's paycheck split once it begins (keptPlans.ts), so
// the plan the owner follows holds still. Run on the notifier's timer and
// after every bank sync, so the plan is kept soon after payday, before most
// of it is paid, whether or not the app is opened.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { Settings } from '../settings.js'
import { keepSplit, readKeptSplit } from './keptPlans.js'
import { readPayPeriod, readPlaybook } from './read.js'

/** Keeps the current pay period's split if none is kept yet; true when one was. */
export async function keepPaycheckPlan(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<boolean> {
  // The pay period alone first: cheap, and enough to tell whether one is kept.
  const period = await readPayPeriod(db, settings, today)
  if (!period || (await readKeptSplit(db, period.end))) return false
  const { split } = await readPlaybook(db, settings, today, now)
  if (!split) return false
  // Kept as planned: progress is worked out fresh on every read.
  const lines = split.lines.map(({ doneCents: _done, done: _isDone, ...line }) => line)
  const planned = { paycheckCents: split.paycheckCents, lines, shortCents: split.shortCents }
  await keepSplit(db, split, planned)
  return true
}
