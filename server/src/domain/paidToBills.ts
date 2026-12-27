// Bill payments over a stretch, taken out of the typical month's spending to
// give everyday spending (profile/income.ts): the bills are counted on their
// own (before payday, in the paycheck split) and would otherwise count twice.
//
// Taking out too much makes everyday spending look low and checking look
// spare, so a payment counts toward a bill only when all of these hold:
// - it pays the bill as a bill finds its own payment (PAYS_BILL in
//   billMatchSql.ts, or by shown name in billPayments.ts), and it is filed as
//   spending;
// - its amount is the bill's, give or take what a bill change allows
//   (billChanges.ts), unless the bill's amount varies; one that swings with
//   the season stays within SEASON_TIMES of the average its owner gave;
// - it is one of no more payments than the bill falls due in the stretch;
// and what a bill takes out of a stretch is never more than its amount times
// the times it falls due in it, but for a seasonal one, whose winter costs
// more than its average and is counted at that average instead. So a short
// pattern ("costco" for a yearly membership) never takes the shopping that
// shares its name. A payment that misses any test stays in everyday spending,
// which only makes the estimate more careful.
//
// A bill whose average Leeway worked out from a year of its own payments
// (billYears.ts) takes every one of them: they are all in that average.

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { dueBetween, type DueSeries } from '../lib/schedule.js'
import { isAmountChange } from './billAmountChange.js'
import { rangeParams, WHOLE_IN_RANGES_SQL, type DateRange } from './categoryTotals.js'
import { MATCHED_IN_SQL, PAYS_BILL, VARIES } from './billMatchSql.js'
import { shownNamePayments } from './billPayments.js'
import { countedSql } from './counted.js'
import type { Movement } from './transfers.js'

/** A payment of a seasonal bill is within this many times its average, either way. */
const SEASON_TIMES = 3

/** A bill whose payments Leeway can find. */
export interface MatchedBill extends DueSeries {
  id: string
  amountCents: number
  /** What it comes to over a year, for one that swings with the season. */
  averageCents: number | null
  /** The same, worked out from a year of its payments (billYears.ts). */
  learnedAverageCents: number | null
  amountVaries: boolean
}

/** A payment that pays a bill: one for each bill it pays. */
export interface MatchedPayment {
  id: string
  billId: string
  date: IsoDate
  amountCents: number
}

/** The bills with a pattern or a category to find payments by: the only ones taken out of everyday spending. */
export async function matchedBills(db: Db): Promise<MatchedBill[]> {
  const { rows } = await db.query<MatchedBill>(
    `SELECT b.id, b.amount_cents AS "amountCents", b.cadence, b.anchor_date AS "anchorDate",
       b.last_due_on AS "lastDueOn", b.average_cents AS "averageCents",
       b.learned_average_cents AS "learnedAverageCents", ${VARIES} AS "amountVaries"
     FROM bills b
     WHERE b.match_pattern IS NOT NULL OR b.category_id IS NOT NULL
     ORDER BY b.id`,
  )
  return rows
}

/** A line of spending, with the bills SQL finds that it pays. */
interface SpentLine extends Movement {
  id: string
  date: IsoDate
  billIds: string[]
}

/** Spending filed under an expense category in the ranges, with each bill it pays. */
export async function matchedPayments(
  db: Db,
  ranges: DateRange[],
  includePending: boolean,
): Promise<MatchedPayment[]> {
  const { rows } = await db.query<SpentLine>(
    `SELECT t.id, t.date, t.name, t.merchant_name AS "merchantName",
       t.amount_cents AS "amountCents", a.type AS "accountType",
       t.provider_category_primary AS "providerCategoryPrimary",
       t.provider_category_detailed AS "providerCategoryDetailed",
       ARRAY(SELECT b.id FROM bills b WHERE ${MATCHED_IN_SQL} AND ${PAYS_BILL}
         ORDER BY b.id) AS "billIds"
     ${WHOLE_IN_RANGES_SQL} AND ${countedSql()} AND c.kind = 'expense' AND t.amount_cents > 0
     ORDER BY t.date, t.id`,
    rangeParams(ranges, includePending),
  )
  const paysByName = await shownNamePayments(db)
  return rows.flatMap(({ id, date, amountCents, billIds, ...line }) =>
    [...billIds, ...paysByName({ ...line, amountCents }).map((bill) => bill.id)].map((billId) => ({
      ...{ id, billId, date, amountCents },
    })),
  )
}

/** Whether a payment fits what the bill costs. */
function fits({ amountCents, averageCents, amountVaries }: MatchedBill, paidCents: number) {
  if (averageCents !== null) {
    return paidCents <= averageCents * SEASON_TIMES && paidCents * SEASON_TIMES >= averageCents
  }
  return amountVaries || !isAmountChange(amountCents, paidCents)
}

/** Whether every payment that pays a bill counts toward it: its worked out average holds them all. */
const takesAll = ({ averageCents, learnedAverageCents }: MatchedBill) =>
  averageCents === null && learnedAverageCents !== null

/** The payments that fit what the bill costs, closest first, no more of them than it falls due. */
function fittingPayments(bill: MatchedBill, paying: MatchedPayment[], due: number) {
  const off = (payment: MatchedPayment) => Math.abs(payment.amountCents - bill.amountCents)
  return paying
    .filter((payment) => fits(bill, payment.amountCents))
    .sort((a, b) => off(a) - off(b))
    .slice(0, due)
}

/**
 * What one bill takes out of one range: the payments that fit it, capped at
 * its amount each time it falls due unless it is seasonal, or all of them
 * when its average holds them all. Each payment it takes goes into `taken`,
 * so no other bill it also pays takes it again.
 */
function paidToBill(
  bill: MatchedBill,
  range: DateRange,
  payments: MatchedPayment[],
  taken: Set<string>,
): number {
  const due = dueBetween(bill, range.start, addDays(range.end, -1)).length
  const paying = payments.filter(
    (payment) =>
      payment.billId === bill.id &&
      !taken.has(payment.id) &&
      payment.date >= range.start &&
      payment.date < range.end,
  )
  const counted = takesAll(bill) ? paying : fittingPayments(bill, paying, due)
  for (const payment of counted) taken.add(payment.id)
  const paid = counted.reduce((sum, payment) => sum + payment.amountCents, 0)
  const seasonal = bill.averageCents !== null || takesAll(bill)
  return seasonal ? paid : Math.min(paid, bill.amountCents * due)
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
