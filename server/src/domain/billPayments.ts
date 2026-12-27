// Finding the payment for a bill that reads shown names: one an assistant
// added or re-patterned (see the reads column, migration 016). Bills that
// read the bank's text, or match by category, are matched in SQL
// (billMatchSql.ts); what adds up payments of every bill asks both.

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { accountMasks } from './accounts.js'
import { MATCHED_IN_SQL, PAYMENT, PAYS_BILL } from './billMatchSql.js'
import { textKey } from './merchantKey.js'
import { shownKeysOf } from './ruleText.js'
import type { RuleReads } from './rules.js'
import type { Movement } from './transfers.js'

/** What matching a bill reads and fills in. */
interface MatchingBill {
  reads: RuleReads
  matchPattern: string | null
  /** The account it is paid from: its latest payment's, once one is found. */
  accountId: string | null
  lastPaidDate: IsoDate | null
  lastPaidCents: number | null
}

/**
 * How far back a bill that reads shown names looks for its payment: past the
 * early window of a yearly bill's last due date, so its status is the same as
 * if it looked at every payment. Only the last payment shown can differ, for
 * a bill not paid in that time.
 */
const SHOWN_NAME_LOOKBACK_DAYS = 400

/** A payment as a shown name is worked out from it. */
interface Payment extends Movement {
  date: IsoDate
  accountId: string
}

/** Payments in the lookback, newest first, for the bills that read shown names. */
async function recentPayments(db: Db, today: IsoDate): Promise<Payment[]> {
  const { rows } = await db.query<Payment>(
    `SELECT t.date, t.account_id AS "accountId", t.name, t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       t.provider_category_primary AS "providerCategoryPrimary",
       t.provider_category_detailed AS "providerCategoryDetailed", a.type AS "accountType"
     FROM transactions t JOIN accounts a ON a.id = t.account_id
     WHERE ${PAYMENT} AND t.date BETWEEN $1 AND $2
     ORDER BY t.date DESC, t.id`,
    [addDays(today, -SHOWN_NAME_LOOKBACK_DAYS), today],
  )
  return rows
}

/** A bill that reads shown names, as it is matched to what pays it. */
interface ShownNameBill {
  id: string
  matchPattern: string
  /** Whether it is filed as moving money, so it is no spending. */
  moved: boolean
}

/** Which of the bills that read shown names a payment pays, judged as paidByShownName judges it. */
export async function shownNamePayments(
  db: Db,
): Promise<(payment: Movement) => Pick<ShownNameBill, 'id' | 'moved'>[]> {
  const { rows } = await db.query<ShownNameBill>(
    `SELECT b.id, b.match_pattern AS "matchPattern", c.kind IS NOT DISTINCT FROM 'transfer' AS moved
     FROM bills b LEFT JOIN categories c ON c.id = b.category_id
     WHERE b.match_pattern IS NOT NULL AND b.reads = 'shown_name' ORDER BY b.id`,
  )
  if (rows.length === 0) return () => []
  const masks = await accountMasks(db)
  const bills = rows.map(({ matchPattern, ...bill }) => ({ bill, pattern: textKey(matchPattern) }))
  return (payment) => {
    const keys = shownKeysOf(payment, masks)
    return bills
      .filter(({ pattern }) => keys.some((key) => key.includes(pattern)))
      .map(({ bill }) => bill)
  }
}

/** A payment as its bill is looked for: the bill SQL finds, and the text a shown name is made from. */
interface PaymentWithBill extends Movement {
  billId: string | null
}

/** The bill a transaction pays, or null when it pays none or is no payment. */
export async function billOfTransaction(
  db: Db,
  id: string,
): Promise<{ id: string; name: string } | null> {
  const { rows } = await db.query<PaymentWithBill>(
    `SELECT t.name, t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       t.provider_category_primary AS "providerCategoryPrimary",
       t.provider_category_detailed AS "providerCategoryDetailed", a.type AS "accountType",
       (SELECT b.id FROM bills b WHERE ${MATCHED_IN_SQL} AND ${PAYS_BILL}
         ORDER BY b.created_at, b.id LIMIT 1) AS "billId"
     FROM transactions t JOIN accounts a ON a.id = t.account_id
     WHERE t.id = $1 AND ${PAYMENT}`,
    [id],
  )
  const payment = rows[0]
  if (!payment) return null
  const billId = payment.billId ?? (await shownNamePayments(db))(payment)[0]?.id
  if (!billId) return null
  const bills = await db.query<{ id: string; name: string }>(
    'SELECT id, name FROM bills WHERE id = $1',
    [billId],
  )
  return bills.rows[0] ?? null
}

/**
 * Bills that read shown names, with the newest payment whose shown name holds
 * the pattern, compared as merchant keys like the bank text is. The bank's
 * text is never read for them, so a pattern an assistant chose finds only
 * what the assistant can already see. The bill follows the account that
 * payment came out of.
 */
export async function paidByShownName<Row extends MatchingBill>(
  db: Db,
  rows: Row[],
  today: IsoDate,
): Promise<Row[]> {
  if (!rows.some((row) => row.reads === 'shown_name' && row.matchPattern)) return rows
  const [payments, masks] = await Promise.all([recentPayments(db, today), accountMasks(db)])
  // Every name a payment was shown under, so a pattern saved from an earlier one still finds it.
  const keyed = payments.map((payment) => ({
    payment,
    keys: shownKeysOf(payment, masks),
  }))
  return rows.map((row) => {
    if (row.reads !== 'shown_name' || !row.matchPattern) return row
    const pattern = textKey(row.matchPattern)
    const paid = keyed.find(({ keys }) => keys.some((key) => key.includes(pattern)))?.payment
    return {
      ...row,
      accountId: paid?.accountId ?? row.accountId,
      lastPaidDate: paid?.date ?? null,
      lastPaidCents: paid?.amountCents ?? null,
    }
  })
}
