// What the transactions a filter matches come to: in the days it asks about,
// and in each of the last twelve months whatever those days are, so "what
// does coffee cost me a month?" has an answer. They are counted by the very
// rules budgets and trends count by (categoryTotals.ts): moves between the
// owner's own accounts, transactions left out of totals, hidden accounts and,
// if the owner says so, pending ones are left out, and only the part of a
// split transaction filed under the category asked about counts.

import type { z } from 'zod'
import type { Db } from '../db/pool.js'
import { addDays, addMonths, type IsoDate } from '../lib/dates.js'
import { COUNTED_IN_RANGES_SQL, rangeParams, type DateRange } from './categoryTotals.js'
import { spendingSql } from './counted.js'
import { firstTransactionDay, monthStarts } from './monthlyTotals.js'
import {
  matchingIds,
  transactionFilterSchema,
  transactionsByIds,
  type SearchScope,
  type Transaction,
} from './transactions.js'

/** How many months are totalled, the running one included. */
export const MONTHS_TOTALLED = 12

export const transactionTotalsInputSchema = transactionFilterSchema.omit({
  includeExcluded: true,
  limit: true,
  offset: true,
})

export interface MatchTotals {
  /** Spent, less refunds. */
  spentCents: number
  /** Money in filed as income. */
  incomeCents: number
  /** Transactions counted in the two. */
  count: number
}

export interface MatchMonth extends MatchTotals {
  /** The month's first day. */
  start: IsoDate
  /** The month still running, so its totals are only so far. */
  current: boolean
}

export interface TransactionTotals {
  /** In the days asked about, or since the history starts. */
  total: MatchTotals
  /** The largest purchase in them; null with none. */
  biggest: Pick<Transaction, 'id' | 'displayName' | 'date' | 'amountCents'> | null
  /** Oldest first, the running month last; the dates asked about do not narrow these. */
  months: MatchMonth[]
  /** Averaged over the whole months the bank history covers; null before there is one. */
  averageMonth: Pick<MatchTotals, 'spentCents' | 'incomeCents'> | null
}

type Filter = z.infer<typeof transactionTotalsInputSchema>

/** Far enough either way to hold every transaction. */
const ALWAYS: DateRange = { start: '1900-01-01', end: '9999-12-31' }

/** Which lines of the matching transactions count: all, or only those in the category asked about. */
function lineSql(
  categoryId: Filter['categoryId'],
  param: number,
): { sql: string; params: string[] } {
  if (categoryId === undefined) return { sql: '', params: [] }
  if (categoryId === 'uncategorized') return { sql: 'AND t.category_id IS NULL', params: [] }
  return { sql: `AND t.category_id = $${param}`, params: [categoryId] }
}

/** The matching transactions' totals in each range, and the largest purchase in each. */
async function totalsIn(
  db: Db,
  ids: string[],
  ranges: DateRange[],
  { categoryId, accountId, accountIds }: Filter,
  includePending: boolean,
): Promise<(MatchTotals & { biggestId: string | null })[]> {
  // An account asked for by name counts even when it is hidden, as in every read of one account.
  const accounts = accountId ? [accountId] : (accountIds ?? null)
  const base = [...rangeParams(ranges, includePending, accounts), ids]
  const line = lineSql(categoryId, base.length + 1)
  const { rows } = await db.query<MatchTotals & { range: number; biggestId: string | null }>(
    `SELECT r.n::int AS range,
       coalesce(sum(t.amount_cents) FILTER (WHERE ${spendingSql()}), 0)::bigint AS "spentCents",
       coalesce(-sum(t.amount_cents) FILTER (WHERE c.kind = 'income'), 0)::bigint AS "incomeCents",
       count(DISTINCT t.id)::int AS count,
       (array_agg(t.id ORDER BY t.amount_cents DESC, t.date DESC, t.id)
         FILTER (WHERE ${spendingSql()} AND t.amount_cents > 0))[1] AS "biggestId"
     ${COUNTED_IN_RANGES_SQL} AND t.id = ANY($${base.length}::uuid[]) ${line.sql}
     GROUP BY r.n`,
    [...base, ...line.params],
  )
  const byRange = new Map(rows.map(({ range, ...totals }) => [range, totals]))
  const none = { spentCents: 0, incomeCents: 0, count: 0, biggestId: null }
  // WITH ORDINALITY counts from 1.
  return ranges.map((_, i) => byRange.get(i + 1) ?? none)
}

/** A month's average over the whole months held: the ones that began after the history did, and are over. */
export function averageOf(
  months: MatchMonth[],
  historyStart: IsoDate | null,
): TransactionTotals['averageMonth'] {
  const whole = months.filter(
    (month) => !month.current && historyStart !== null && month.start >= historyStart,
  )
  if (whole.length === 0) return null
  const mean = (key: 'spentCents' | 'incomeCents') =>
    Math.round(whole.reduce((sum, month) => sum + month[key], 0) / whole.length)
  return { spentCents: mean('spentCents'), incomeCents: mean('incomeCents') }
}

/** What the matching transactions come to; see the top of this file. */
export async function transactionTotals(
  db: Db,
  filter: Filter,
  { today, includePending }: { today: IsoDate; includePending: boolean },
  scope?: SearchScope,
): Promise<TransactionTotals> {
  const { start, end, ...what } = filter
  // Matched once for every range: the dates only pick which of them count where.
  const ids = await matchingIds(db, transactionFilterSchema.parse(what), scope)
  const starts = monthStarts(today, MONTHS_TOTALLED)
  const ranges = [
    { start: start ?? ALWAYS.start, end: end ? addDays(end, 1) : ALWAYS.end },
    ...starts.map((first) => ({ start: first, end: addMonths(first, 1) })),
  ]
  const [asked, ...monthly] = await totalsIn(db, ids, ranges, filter, includePending)
  const { biggestId, ...total } = asked!
  const [biggest] = await transactionsByIds(db, biggestId ? [biggestId] : [])
  const months = monthly.map(({ biggestId: _biggest, ...totals }, i) => ({
    ...totals,
    start: starts[i]!,
    current: i === starts.length - 1,
  }))
  return {
    total,
    biggest: biggest
      ? {
          id: biggest.id,
          displayName: biggest.displayName,
          date: biggest.date,
          amountCents: biggest.amountCents,
        }
      : null,
    months,
    averageMonth: averageOf(months, await firstTransactionDay(db)),
  }
}
