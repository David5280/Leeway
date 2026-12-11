// Money in and out of the accounts the Accounts dashboard shows, by budget
// period, for "Did more come in than went out?" (accountView.ts).
//   - Pay counts in the period it pays for: from the day its paycheck landed
//     (payWindows), so one paid a day early, as before Thanksgiving, never
//     lands in the period before. Everything else keeps the period's own days.
//   - A transfer between two accounts shown only moves money among them, so it
//     is left out. One to or from an account not shown, like a card payment out
//     of checking when only checking is shown, did leave or reach them, so it
//     counts. With every account shown, every transfer is left out (counted.ts).
// Excluded transactions are always left out, and pending ones when the owner
// says so.

import type { Db } from '../db/pool.js'
import { addDays } from '../lib/dates.js'
import type { DateRange } from './categoryTotals.js'
import { countedSql } from './counted.js'
import { loadTransferPairs } from './transferPairs.js'

/** A budget period, and the days its pay counts (payWindows). */
export interface FlowRange extends DateRange {
  pay: DateRange
}

export interface FlowAccounts {
  /** The accounts shown. */
  ids: string[]
  /** True when they are every account, so every transfer stays among them. */
  every: boolean
}

export interface MoneyFlow {
  inCents: number
  outCents: number
}

/** Money in and out of the accounts in each range, in the ranges' order. */
export async function moneyInAndOut(
  db: Db,
  ranges: FlowRange[],
  includePending: boolean,
  accounts: FlowAccounts,
): Promise<MoneyFlow[]> {
  const flows = await countedFlows(db, ranges, includePending, accounts.ids)
  if (accounts.every || ranges.length === 0) return flows
  for (const { index, amountCents } of await transfersOut(db, ranges, includePending, accounts)) {
    const flow = flows[index]!
    if (amountCents < 0) flow.inCents -= amountCents
    else flow.outCents += amountCents
  }
  return flows
}

/** Every transaction but transfers, in one query; pay by its own days. */
async function countedFlows(
  db: Db,
  ranges: FlowRange[],
  includePending: boolean,
  ids: string[],
): Promise<MoneyFlow[]> {
  const { rows } = await db.query<{ range: number; inCents: number; outCents: number }>(
    `SELECT r.n::int AS range,
       coalesce(sum(-t.amount_cents) FILTER (WHERE t.amount_cents < 0 AND CASE
         WHEN c.kind = 'income' THEN t.date >= r.pay_start AND t.date < r.pay_end
         ELSE t.date >= r.start_date AND t.date < r.end_date END), 0)::bigint AS "inCents",
       coalesce(sum(t.amount_cents) FILTER (WHERE t.amount_cents > 0
         AND t.date >= r.start_date AND t.date < r.end_date), 0)::bigint AS "outCents"
     FROM unnest($1::date[], $2::date[], $3::date[], $4::date[])
       WITH ORDINALITY AS r(start_date, end_date, pay_start, pay_end, n)
     JOIN transaction_lines t ON (t.date >= r.start_date AND t.date < r.end_date)
       OR (t.date >= r.pay_start AND t.date < r.pay_end)
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.account_id = ANY($6::uuid[]) AND NOT t.excluded
       AND ($5 OR NOT t.pending)
       AND ${countedSql()}
     GROUP BY r.n`,
    [
      ranges.map((r) => r.start),
      ranges.map((r) => r.end),
      ranges.map((r) => r.pay.start),
      ranges.map((r) => r.pay.end),
      includePending,
      ids,
    ],
  )
  // A range with no transactions has no row; WITH ORDINALITY counts from 1.
  return ranges.map((_, index) => {
    const row = rows.find((r) => r.range === index + 1)
    return { inCents: row?.inCents ?? 0, outCents: row?.outCents ?? 0 }
  })
}

/**
 * The transfers of the accounts shown whose other side is not shown (or was
 * never found), with the index of the range each falls in.
 */
async function transfersOut(
  db: Db,
  ranges: FlowRange[],
  includePending: boolean,
  accounts: FlowAccounts,
): Promise<{ index: number; amountCents: number }[]> {
  const start = ranges[0]!.start
  const end = ranges.at(-1)!.end
  const { rows } = await db.query<{ id: string; date: string; amountCents: number }>(
    `SELECT t.id, t.date, t.amount_cents::bigint AS "amountCents"
     FROM transaction_lines t JOIN categories c ON c.id = t.category_id
     WHERE c.kind = 'transfer' AND t.account_id = ANY($1::uuid[]) AND NOT t.excluded
       AND ($2 OR NOT t.pending) AND t.date >= $3 AND t.date < $4`,
    [accounts.ids, includePending, start, end],
  )
  if (rows.length === 0) return []
  // Pairs read both inclusive; the ranges end the day before their end.
  const pairs = await loadTransferPairs(db, start, addDays(end, -1))
  const shown = new Set(accounts.ids)
  return rows
    .filter((row) => !shown.has(pairs.get(row.id)?.accountId ?? ''))
    .map((row) => ({
      index: ranges.findIndex((range) => row.date >= range.start && row.date < range.end),
      amountCents: row.amountCents,
    }))
}
