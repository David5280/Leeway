// Keeps each pay period's paycheck split once it begins (keptPlans.ts), so
// the plan the owner follows holds still. Run on the notifier's timer and
// after every bank sync, so the plan is kept soon after payday, before most
// of it is paid, whether or not the app is opened. A kept plan that no longer
// stands (keptPlans.ts), such as one made before a bill due this pay period
// was added, or that a card's new statement has overtaken (newStatements.ts),
// is planned again. One kept before a split recorded what each card
// owed (PaycheckSplit's debts) gets that added, its amounts left as they are.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { listAccounts } from '../accounts.js'
import { listEveryBill } from '../bills.js'
import { readBillsFromCash } from '../cardBills.js'
import { planChoice } from '../savings/planSettings.js'
import type { Settings } from '../settings.js'
import { keepSplit, readKept, stands } from './keptPlans.js'
import { overtakenByStatement } from './newStatements.js'
import { periodBills } from './plan.js'
import { readPayPeriod } from './payPeriod.js'
import { paidIntoBetween } from './progressFacts.js'
import { readPlaybook } from './read.js'
import type { PaycheckSplit } from './split.js'
import { splitDebts } from './splitDebts.js'
import { splitBills } from './splitFacts.js'

/** A split as kept, with the payday its pay period ends on. */
type Kept = { nextPayday: IsoDate; split: PaycheckSplit }

/** The split kept for the pay period starting then, if it still stands; read cheaply. */
async function readStanding(
  db: Db,
  settings: Settings,
  periodStart: IsoDate,
  today: IsoDate,
): Promise<Kept | null> {
  const kept = await readKept(db, periodStart)
  if (!kept) return null
  // The same bills the plan counts (read.ts), so a kept split compares like for like.
  const fromCash = await readBillsFromCash(db, await listEveryBill(db, today))
  const bills = periodBills(fromCash, periodStart, kept.nextPayday, today)
  if (!stands(kept.split, planChoice(settings.savingsPlan), splitBills(bills))) return null
  return (await overtakenByStatement(db, kept.split, { ...kept, periodStart }, today)) ? null : kept
}

/**
 * Adds what each card owed to a split kept without it, while the cards still
 * stand as they were planned: nothing paid into them, and no newer statement.
 * Otherwise what they owed then can no longer be told, and it stays without.
 */
async function recordDebts(
  db: Db,
  periodStart: IsoDate,
  kept: Kept,
  today: IsoDate,
): Promise<boolean> {
  const { nextPayday, split } = kept
  const plannedOn = split.plannedOn ?? periodStart
  const debts = await splitDebts(db, periodStart, nextPayday, today)
  const accountIds = debts.map((debt) => debt.accountId)
  const paid = await paidIntoBetween(db, accountIds, { start: plannedOn, end: nextPayday }, today)
  if (paid.size > 0) return false
  const accounts = await listAccounts(db, false)
  const newer = accounts.some(
    ({ id, bankDetails }) =>
      accountIds.includes(id) && (bankDetails?.lastStatementDate ?? '') > plannedOn,
  )
  if (newer) return false
  await keepSplit(db, { periodStart, nextPayday }, { ...split, debts })
  return true
}

/** Keeps the current pay period's split if none that stands is kept yet; true when one was, or was added to. */
export async function keepPaycheckPlan(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<boolean> {
  // The pay period, the kept split and its bills first: a few reads, and
  // enough to tell whether there is anything to keep.
  const period = await readPayPeriod(db, settings, today)
  if (!period) return false
  const kept = await readStanding(db, settings, period.end, today)
  if (kept) return kept.split.debts ? false : recordDebts(db, period.end, kept, today)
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
