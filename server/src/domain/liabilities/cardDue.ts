// A card payment still owed: its bank's due date and minimum, less whatever
// was paid since the statement. Safe to spend counts one due by payday as a
// bill (cashFlow.ts), so the money for it is never spent twice.
//
// Only cards: a loan's payment leaves checking as spending, so it is usually
// tracked as a bill already, and counting the bank's figure too would hold
// the same money back twice. A loan's details still show on its page.
//
// A payment shows two ways: the bank's own last payment, which it may report a
// day or more late, and the payments that already reached the card here. The
// larger of the two counts, so neither view's delay leaves a paid card owing.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { Account } from '../accounts.js'
import { CARD_PAYMENT_CODE } from '../transfers.js'

export interface PaymentDue {
  accountId: string
  /** The account's name, as shown everywhere. */
  name: string
  dueDate: IsoDate
  /** What is still owed toward the statement's minimum. */
  minimumCents: number
  /** What is still owed toward the statement's balance, which leaves no interest; null when unknown. */
  statementCents: number | null
  /** Past its due date, or flagged overdue by the bank. */
  overdue: boolean
}

export type DueAccount = Pick<Account, 'id' | 'name' | 'bankDetails' | 'balanceCents'>

/**
 * The payment an account still owes, or null when nothing is: no due date or
 * minimum from the bank, nothing owed on the card now, or the minimum already
 * paid. `paidCents` is what
 * reached the account since its statement, as read here.
 */
export function paymentDue(
  account: DueAccount,
  paidCents: number,
  today: IsoDate,
): PaymentDue | null {
  const details = account.bankDetails
  const dueDate = details?.nextPaymentDueDate
  const minimum = details?.minimumPaymentCents
  if (!details || !dueDate || !minimum || minimum <= 0) return null
  // A card paid off (or overpaid) owes nothing, whatever its last statement asked.
  if (account.balanceCents !== null && account.balanceCents <= 0) return null

  const paid = Math.max(paidCents, bankPaidSinceStatement(details))
  const minimumCents = Math.max(0, minimum - paid)
  if (minimumCents === 0) return null
  const statement = details.lastStatementBalanceCents
  return {
    accountId: account.id,
    name: account.name,
    dueDate,
    minimumCents,
    statementCents: statement === null ? null : Math.max(0, statement - paid),
    overdue: details.isOverdue === true || dueDate < today,
  }
}

/** The bank's last payment, when it came after the latest statement (so toward it). */
export function bankPaidSinceStatement(details: NonNullable<Account['bankDetails']>): number {
  const { lastPaymentDate, lastPaymentCents, lastStatementDate } = details
  if (!lastPaymentDate || !lastPaymentCents || !lastStatementDate) return 0
  return lastPaymentDate > lastStatementDate ? lastPaymentCents : 0
}

/**
 * Payments that reached each account after its latest statement, by account
 * id: money in that the bank codes as a card or loan payment or a transfer
 * in, so a refund from a shop does not count as paying the card. A pending
 * payment counts, as checking's balance already shows it gone.
 */
export async function paidSinceStatements(
  db: Db,
  accounts: DueAccount[],
): Promise<Map<string, number>> {
  const statements = accounts.filter((account) => account.bankDetails?.lastStatementDate)
  if (statements.length === 0) return new Map()
  const { rows } = await db.query<{ accountId: string; paidCents: string }>(
    `SELECT t.account_id AS "accountId", sum(-t.amount_cents) AS "paidCents"
     FROM transactions t
     JOIN unnest($1::uuid[], $2::date[]) AS s (account_id, statement_date)
       ON s.account_id = t.account_id
     WHERE t.amount_cents < 0 AND t.date > s.statement_date AND NOT t.excluded
       AND (t.provider_category_detailed = $3
         OR t.provider_category_primary IN ('LOAN_PAYMENTS', 'TRANSFER_IN'))
     GROUP BY t.account_id`,
    [
      statements.map((account) => account.id),
      statements.map((account) => account.bankDetails!.lastStatementDate),
      CARD_PAYMENT_CODE,
    ],
  )
  return new Map(rows.map((row) => [row.accountId, Number(row.paidCents)]))
}

/** Every card payment the counted accounts still owe, soonest due first. */
export async function paymentsDue(
  db: Db,
  accounts: DueAccount[],
  today: IsoDate,
): Promise<PaymentDue[]> {
  const owing = accounts.filter(
    (account) => account.bankDetails?.kind === 'credit' && account.bankDetails.nextPaymentDueDate,
  )
  const paid = await paidSinceStatements(db, owing)
  return owing
    .map((account) => paymentDue(account, paid.get(account.id) ?? 0, today))
    .filter((due): due is PaymentDue => due !== null)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name))
}

/** Card payments due by payday, added up for a digest that names no account. */
export interface PaymentsTotal {
  count: number
  /** Still owed toward their minimums: what safe to spend holds back. */
  minimumCents: number
  /** Still owed toward card statement balances, which leaves no interest; null when no bank gives one. */
  statementCents: number | null
  overdue: number
}

/** The payments among bills due (those with an account), totalled. */
export function paymentsTotal(
  due: {
    accountId?: string
    amountCents: number
    statementCents?: number | null
    overdue: boolean
  }[],
): PaymentsTotal {
  const payments = due.filter((item) => item.accountId)
  const statements = payments
    .map((item) => item.statementCents)
    .filter((cents): cents is number => cents !== null && cents !== undefined)
  return {
    count: payments.length,
    minimumCents: payments.reduce((sum, item) => sum + item.amountCents, 0),
    statementCents:
      statements.length === 0 ? null : statements.reduce((sum, cents) => sum + cents, 0),
    overdue: payments.filter((item) => item.overdue).length,
  }
}

/** Interest the banks charged across the accounts' latest statements, or null when none says. */
export function statementInterest(accounts: Pick<Account, 'bankDetails'>[]): number | null {
  const charges = accounts
    .map((account) => account.bankDetails?.interestChargedCents)
    .filter((cents): cents is number => cents !== null && cents !== undefined)
  return charges.length === 0 ? null : charges.reduce((sum, cents) => sum + cents, 0)
}
