// What the cards' interest has cost, month by month, as the banks charged it
// (INTEREST_CHARGE_CODE): the record behind the estimate in
// cardInterest.ts. A charge given back the same month nets out, and a month
// never shows less than nothing.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { rangeParams, WHOLE_IN_RANGES_SQL, type DateRange } from './categoryTotals.js'
import { spendingSql } from './counted.js'
import { INTEREST_CHARGE_CODE } from './liabilities/interestCharges.js'
import { monthStarts } from './monthlyTotals.js'

/** How many months of interest are shown: a year, ending with this one. */
export const INTEREST_MONTHS = 12

export interface InterestMonth {
  /** The month's first day. */
  month: IsoDate
  /** Interest charged in it, so far for the month under way. */
  cents: number
}

export interface InterestPaid {
  /** Oldest first, ending with the month under way. */
  months: InterestMonth[]
  /** Interest charged over those months. */
  totalCents: number
}

/** Each month's interest, from the net charges per month the banks show. Pure. */
export function interestPaidOf(byMonth: Map<IsoDate, number>, today: IsoDate): InterestPaid {
  const months = monthStarts(today, INTEREST_MONTHS).map((month) => ({
    month,
    cents: Math.max(0, byMonth.get(month) ?? 0),
  }))
  return { months, totalCents: months.reduce((sum, month) => sum + month.cents, 0) }
}

/** Interest charged each month for the last year, from accounts the owner counts. */
export async function readInterestPaid(db: Db, today: IsoDate): Promise<InterestPaid> {
  const [first] = monthStarts(today, INTEREST_MONTHS)
  const { rows } = await db.query<{ month: IsoDate; cents: number }>(
    `SELECT to_char(date_trunc('month', t.date), 'YYYY-MM-DD') AS month,
            SUM(t.amount_cents)::int AS cents
     FROM transactions t JOIN accounts a ON a.id = t.account_id
     WHERE t.provider_category_detailed = $1 AND t.date >= $2 AND t.date <= $3
       AND NOT t.excluded AND NOT a.hidden AND NOT t.pending
     GROUP BY 1`,
    [INTEREST_CHARGE_CODE, first, today],
  )
  return interestPaidOf(new Map(rows.map((row) => [row.month, row.cents])), today)
}

/**
 * Interest charged over these days that spending counts, posted only, as a
 * typical month's spending is. A payoff plan charges interest itself, so
 * whatever feeds one takes this out first (horizon/read.ts).
 */
export async function interestInSpending(db: Db, ranges: DateRange[]): Promise<number> {
  const { rows } = await db.query<{ cents: number }>(
    `SELECT coalesce(SUM(t.amount_cents), 0)::int AS cents
     ${WHOLE_IN_RANGES_SQL} AND ${spendingSql()}
       AND t.provider_category_detailed = '${INTEREST_CHARGE_CODE}'`,
    rangeParams(ranges, false),
  )
  return Math.max(0, rows[0]!.cents)
}
