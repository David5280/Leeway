// Keeps each pay period's paycheck split once it begins (keptPlans.ts), so
// the plan the owner follows holds still. Run on the notifier's timer and
// after every bank sync, so the plan is kept soon after payday, before most
// of it is paid, whether or not the app is opened.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { Settings } from '../settings.js'
import { hasKeptSplit, keepSplit } from './keptPlans.js'
import { readPlaybook } from './read.js'

/** Keeps today's pay period's split if none is kept yet; true when one was. */
export async function keepPaycheckPlan(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<boolean> {
  if (await hasKeptSplit(db, today)) return false
  const { split } = await readPlaybook(db, settings, today, now)
  if (!split) return false
  // Kept as planned: progress is worked out fresh on every read.
  const lines = split.lines.map(({ doneCents: _done, done: _isDone, ...line }) => line)
  await keepSplit(db, split, {
    paycheckCents: split.paycheckCents,
    lines,
    shortCents: split.shortCents,
  })
  return true
}
