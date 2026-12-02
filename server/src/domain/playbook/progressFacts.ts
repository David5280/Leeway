// What the banks show since payday, for following the paycheck split
// (progress.ts): bills paid, how far each card and loan came down, money put
// into savings, and everyday spending so far.

import type { Db } from '../../db/pool.js'
import { addDays, type IsoDate } from '../../lib/dates.js'
import { isSavingsKind } from '../accountKinds.js'
import { listAccounts } from '../accounts.js'
import { listBills } from '../bills.js'
import { spendingByRange } from '../monthlyTotals.js'
import type { PaycheckPlan } from './plan.js'
import { billKey, type ProgressFacts } from './progress.js'

/**
 * How far each card or loan came down since a day, by account id: every
 * payment and refund in, less every charge, interest and fee. New charges
 * are everyday spending already, so paying them off is not paying down debt.
 * Positive only when the debt fell; a pending one counts, as checking's
 * balance already shows it gone.
 */
export async function paidDownSince(
  db: Db,
  accountIds: string[],
  start: IsoDate,
): Promise<Map<string, number>> {
  const { rows } = await db.query<{ accountId: string; cents: string }>(
    `SELECT account_id AS "accountId", -sum(amount_cents) AS cents
     FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND date >= $2 AND NOT excluded
     GROUP BY account_id`,
    [accountIds, start],
  )
  return new Map(rows.map((row) => [row.accountId, Math.max(0, Number(row.cents))]))
}

/**
 * What moved into the savings and investment accounts since a day, less what
 * moved out, across them all: a move from one to another puts nothing new
 * away. Only transfers count, so interest and gains are not money put away.
 */
export async function savedSince(db: Db, accountIds: string[], start: IsoDate): Promise<number> {
  const { rows } = await db.query<{ cents: string | null }>(
    `SELECT -sum(amount_cents) AS cents
     FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND date >= $2 AND NOT excluded
       AND provider_category_primary IN ('TRANSFER_IN', 'TRANSFER_OUT')`,
    [accountIds, start],
  )
  // No transfers at all sums to null, which reads as 0.
  return Math.max(0, Number(rows[0]!.cents))
}

/** Everything the split's progress needs, as of today. */
export async function readProgressFacts(
  db: Db,
  plan: Pick<PaycheckPlan, 'periodStart' | 'lines'>,
  today: IsoDate,
): Promise<ProgressFacts> {
  const start = plan.periodStart
  const paid = plan.lines.filter((line) => line.kind === 'bill' && line.paid)
  // One at a time: db may be a transaction's client, which runs one query at once.
  const accounts = await listAccounts(db, false)
  const owing = accounts.filter((account) => account.type === 'credit' || account.type === 'loan')
  const saving = accounts.filter((account) => isSavingsKind(account.kind))
  const [spending] = await spendingByRange(db, [{ start, end: addDays(today, 1) }])
  // Bills are lines of their own, so everyday spending leaves out every due
  // date the plan sees paid, for each bill paid since payday.
  const paidSince = await billsPaidSince(db, start, today)
  const billsCents = paid
    .filter((line) => paidSince.has(line.name))
    .reduce((sum, line) => sum + line.amountCents, 0)
  return {
    paidBills: new Set(paid.map((line) => billKey(line.name, line.dueDate))),
    paidByAccount: await paidDownSince(db, ids(owing), start),
    savedCents: await savedSince(db, ids(saving), start),
    spentCents: Math.max(0, spending!.spentCents - billsCents),
  }
}

/**
 * The bills last paid on or after a day, by name. A bill paid early, before
 * payday, was never in this period's spending, so it is not taken off it.
 */
async function billsPaidSince(db: Db, start: IsoDate, today: IsoDate): Promise<Set<string>> {
  const bills = await listBills(db, today)
  return new Set(
    bills
      .filter((bill) => bill.lastPaidDate !== null && bill.lastPaidDate >= start)
      .map((bill) => bill.name),
  )
}

const ids = (accounts: { id: string }[]) => accounts.map((account) => account.id)
