// What the banks show since payday, for following the paycheck split
// (progress.ts): bills paid, payments into each card and loan, money moved
// into savings, and everyday spending so far.

import type { Db } from '../../db/pool.js'
import { addDays, type IsoDate } from '../../lib/dates.js'
import { isSavingsKind } from '../accountKinds.js'
import { listAccounts } from '../accounts.js'
import { spendingByRange } from '../monthlyTotals.js'
import { CARD_PAYMENT_CODE } from '../transfers.js'
import type { PaycheckPlan } from './plan.js'
import { billKey, type ProgressFacts } from './progress.js'

/**
 * Money into each of the accounts since a day, by account id, of the kinds
 * the bank codes as a payment or a transfer in: a card or loan payment, or a
 * deposit moved over from checking. Interest, refunds and pay are left out.
 * A pending one counts, as checking's balance already shows it gone.
 */
export async function movedInSince(
  db: Db,
  accountIds: string[],
  start: IsoDate,
): Promise<Map<string, number>> {
  if (accountIds.length === 0) return new Map()
  const { rows } = await db.query<{ accountId: string; cents: string }>(
    `SELECT account_id AS "accountId", sum(-amount_cents) AS cents
     FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND date >= $2 AND amount_cents < 0 AND NOT excluded
       AND (provider_category_detailed = $3
         OR provider_category_primary IN ('LOAN_PAYMENTS', 'TRANSFER_IN'))
     GROUP BY account_id`,
    [accountIds, start, CARD_PAYMENT_CODE],
  )
  return new Map(rows.map((row) => [row.accountId, Number(row.cents)]))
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
  const paidByAccount = await movedInSince(db, ids(owing), start)
  const saved = await movedInSince(db, ids(saving), start)
  const [spending] = await spendingByRange(db, [{ start, end: addDays(today, 1) }])
  const billsPaidCents = paid.reduce((sum, line) => sum + line.amountCents, 0)
  return {
    paidBills: new Set(paid.map((line) => billKey(line.name, line.dueDate))),
    paidByAccount,
    savedCents: [...saved.values()].reduce((sum, cents) => sum + cents, 0),
    spentCents: Math.max(0, spending!.spentCents - billsPaidCents),
  }
}

const ids = (accounts: { id: string }[]) => accounts.map((account) => account.id)
