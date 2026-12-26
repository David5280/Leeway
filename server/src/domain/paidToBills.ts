// Bill payments over a stretch, taken out of the typical month's spending to
// give everyday spending (profile/income.ts): the bills are counted on their
// own (before payday, in the paycheck split) and would otherwise count twice.
//
// Taking out too much makes everyday spending look low and checking look
// spare, so a payment counts toward a bill only when all of these hold:
// - it pays the bill as a bill finds its own payment (PAYS_BILL in
//   billPayments.ts: the pattern in its bank text, or the bill's category at
//   its exact amount), and it is filed as spending;
// - its amount is the bill's, give or take what a bill change allows
//   (billChanges.ts), unless the bill's amount varies;
// - it is one of no more payments than the bill falls due in the stretch;
// and what a bill takes out of a stretch is never more than its amount times
// the times it falls due in it. So a short pattern ("costco" for a
// yearly membership) never takes the shopping that shares its name. A
// payment that misses any test stays in everyday spending, which only makes
// the estimate more careful.

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { dueBetween, type DueSeries } from '../lib/schedule.js'
import { isAmountChange } from './billAmountChange.js'
import { rangeParams, WHOLE_IN_RANGES_SQL, type DateRange } from './categoryTotals.js'
import { MATCHED_IN_SQL, PAYS_BILL } from './billMatchSql.js'
import { countedSql } from './counted.js'

/** A bill whose payments SQL finds (MATCHED_IN_SQL). */
export interface MatchedBill extends DueSeries {
  id: string
  amountCents: number
  amountVaries: boolean
}

/** A payment that pays a bill (PAYS_BILL): one row per bill it pays. */
export interface MatchedPayment {
  id: string
  billId: string
  date: IsoDate
  amountCents: number
}

/** The bills whose payments SQL finds: the only ones taken out of everyday spending. */
export async function matchedBills(db: Db): Promise<MatchedBill[]> {
  const { rows } = await db.query<MatchedBill>(
    `SELECT b.id, b.amount_cents AS "amountCents", b.cadence, b.anchor_date AS "anchorDate",
       b.last_due_on AS "lastDueOn",
       b.amount_varies AS "amountVaries"
     FROM bills b
     WHERE ${MATCHED_IN_SQL}
     ORDER BY b.id`,
  )
  return rows
}

/** Spending filed under an expense category in the ranges, with each bill it pays. */
async function matchedPayments(
  db: Db,
  ranges: DateRange[],
  includePending: boolean,
): Promise<MatchedPayment[]> {
  const { rows } = await db.query<MatchedPayment>(
    `SELECT t.id, b.id AS "billId", t.date, t.amount_cents AS "amountCents"
     FROM (
       SELECT t.id, t.date, t.amount_cents, t.name, t.merchant_name, t.category_id
       ${WHOLE_IN_RANGES_SQL} AND ${countedSql()}
         AND c.kind = 'expense' AND t.amount_cents > 0
     ) t
     JOIN bills b ON ${MATCHED_IN_SQL} AND ${PAYS_BILL}
     ORDER BY t.date, t.id`,
    rangeParams(ranges, includePending),
  )
  return rows
}

/**
 * What one bill takes out of one range: the payments that fit its amount,
 * closest first, no more of them than it falls due, capped at its amount
 * times that. Each payment it takes goes into `taken`, so no other bill
 * it also pays takes it again.
 */
function paidToBill(
  bill: MatchedBill,
  range: DateRange,
  payments: MatchedPayment[],
  taken: Set<string>,
): number {
  const due = dueBetween(bill, range.start, addDays(range.end, -1)).length
  if (due === 0) return 0
  const off = (payment: MatchedPayment) => Math.abs(payment.amountCents - bill.amountCents)
  const fitting = payments
    .filter(
      (payment) =>
        payment.billId === bill.id &&
        !taken.has(payment.id) &&
        payment.date >= range.start &&
        payment.date < range.end &&
        (bill.amountVaries || !isAmountChange(bill.amountCents, payment.amountCents)),
    )
    .sort((a, b) => off(a) - off(b))
    .slice(0, due)
  for (const payment of fitting) taken.add(payment.id)
  const paid = fitting.reduce((sum, payment) => sum + payment.amountCents, 0)
  return Math.min(paid, bill.amountCents * due)
}

/** What went to bills in each range, in the ranges' order, by the rules above. Pure. */
export function billPaidByRange(
  ranges: DateRange[],
  bills: MatchedBill[],
  payments: MatchedPayment[],
): number[] {
  const taken = new Set<string>()
  return ranges.map((range) =>
    bills.reduce((sum, bill) => sum + paidToBill(bill, range, payments, taken), 0),
  )
}

/** What went to bills in each range, in the ranges' order, read from stored data. */
export async function billPaymentsByRange(
  db: Db,
  ranges: DateRange[],
  includePending: boolean,
): Promise<number[]> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const bills = await matchedBills(db)
  if (bills.length === 0) return ranges.map(() => 0)
  return billPaidByRange(ranges, bills, await matchedPayments(db, ranges, includePending))
}
