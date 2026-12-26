// Money that came in from outside: filed as a transfer, so never income, but
// with no other side in any account Leeway knows. A loan paid out, savings
// moved from another bank, something sold, a card paid by someone else. In a
// stretch that cost more than it brought in, this is most often what covered
// it; and when one was pay after all, the owner can file it as income.

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { rangeParams, WHOLE_IN_RANGES_SQL } from './categoryTotals.js'
import { loadEveryAccountPairs } from './everyAccountPairs.js'
import { getSettings } from './settings.js'
import { transactionsByIds, type Transaction } from './transactions.js'

export interface OutsideMoney {
  /** All of it, however many times it came. */
  totalCents: number
  count: number
  /** The largest ones, the most first; amounts are negative, as all money in. */
  biggest: Transaction[]
}

/** Enough to explain a year; the rest are only counted. */
const MOST_LISTED = 5

/** What came in from outside from `start` to `end`, both inclusive. */
export async function readOutsideMoney(
  db: Db,
  { start, end }: { start: IsoDate; end: IsoDate },
): Promise<OutsideMoney> {
  // One query at a time: db may be a transaction's client.
  const { includePending } = await getSettings(db)
  const { rows } = await db.query<{ id: string; amountCents: number }>(
    `SELECT t.id, t.amount_cents AS "amountCents" ${WHOLE_IN_RANGES_SQL}
       AND c.kind = 'transfer' AND t.amount_cents < 0
     ORDER BY t.amount_cents, t.date DESC, t.id`,
    rangeParams([{ start, end: addDays(end, 1) }], includePending),
  )
  const pairs = await loadEveryAccountPairs(db, start, end)
  const outside = rows.filter((row) => !pairs.has(row.id))
  const biggest = await transactionsByIds(
    db,
    outside.slice(0, MOST_LISTED).map((row) => row.id),
  )
  return {
    totalCents: outside.reduce((sum, row) => sum - row.amountCents, 0),
    count: outside.length,
    biggest: biggest.sort((a, b) => a.amountCents - b.amountCents),
  }
}
