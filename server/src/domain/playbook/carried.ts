// The cash already in checking when a paycheck lands. The split plans it
// with the paycheck (split.ts), so the payday answer covers every dollar the
// owner has to work with, not the paycheck alone.
//
// It is what the spending accounts hold (cashFlow.ts accountCash), less any
// overdraft, less the new paycheck where it has already posted to them, so
// the paycheck is never counted twice. A pending paycheck is not in the
// balance yet, so nothing is taken off for it.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { listAccounts } from '../accounts.js'
import { accountCash, spendingAccounts } from '../cashFlow.js'
import type { Paycheck } from '../pay/paychecks.js'
import { readCurrentPay } from '../pay/source.js'
import type { Settings } from '../settings.js'
import { landedOn } from './window.js'

/** The deposits of the paychecks that landed on or after `since`. */
export const depositsSince = (paychecks: Paycheck[], since: IsoDate): string[] =>
  paychecks.filter((paycheck) => paycheck.date >= since).flatMap((paycheck) => paycheck.depositIds)

/** Posted money in from those deposits to those accounts, as a positive amount. */
async function postedTo(db: Db, depositIds: string[], accountIds: string[]): Promise<number> {
  if (depositIds.length === 0 || accountIds.length === 0) return 0
  const { rows } = await db.query<{ cents: number }>(
    `SELECT COALESCE(-SUM(amount_cents), 0)::int AS cents
     FROM transactions WHERE id = ANY($1) AND account_id = ANY($2)`,
    [depositIds, accountIds],
  )
  return rows[0]!.cents
}

/**
 * The cash in checking beyond the paycheck that opened the pay period on
 * `periodStart`. Below zero when checking is overdrawn by more than that
 * paycheck brought in: the paycheck has to cover that first.
 */
export async function readCarriedCash(
  db: Db,
  settings: Settings,
  today: IsoDate,
  periodStart: IsoDate,
): Promise<number> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const accounts = await spendingAccounts(db, settings, today, await listAccounts(db, false))
  const pay = await readCurrentPay(db, settings, today)
  // A paycheck that came a day early still opened this pay period.
  const since = landedOn(periodStart, pay.employer?.projection.paydays ?? [])
  const newPay = await postedTo(
    db,
    depositsSince(pay.paychecks, since),
    accounts.map((account) => account.id),
  )
  const cash = accounts
    .map(accountCash)
    .reduce((sum, each) => sum + each.cashCents - each.overdraftCents, 0)
  return cash - newPay
}
