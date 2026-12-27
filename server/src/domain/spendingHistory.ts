// The past year's spending sorted by what it says about the days ahead:
// charges that repeat on a schedule, one-off purchases, and the rest, which is
// everyday spending. Read once here, for the rates projections run on and for
// what the owner is shown as out of the ordinary.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { accountMasks } from './accounts.js'
import {
  findSeries,
  historyReader,
  type Found,
  type HistoryReader,
  type StoredTransaction,
} from './recurring.js'
import type { Settings } from './settings.js'
import { oneOffsIn } from './usualSpending.js'

export interface SpendingHistory {
  /** The day of the first transaction that counts. */
  first: IsoDate
  /** Each repeating series, with its charges. */
  found: Found<StoredTransaction>[]
  /** One-off purchases, oldest first. */
  oneOffs: StoredTransaction[]
  /** The rest, which is everyday spending, and any money given back, oldest first. */
  everyday: StoredTransaction[]
  /** Digits that tell the owner's accounts apart, for keeping names readable (transactionName.ts). */
  masks: string[]
}

/** The spending history as of today; null before the first transaction. */
export async function readSpendingHistory(
  db: Db,
  settings: Settings,
  today: IsoDate,
  readHistory: HistoryReader = historyReader(db, today),
): Promise<SpendingHistory | null> {
  // The same filters as the totals: no excluded rows, no hidden accounts, pending only if counted.
  const { rows } = await db.query<{ first: IsoDate | null }>(
    `SELECT min(t.date) AS first
     FROM transactions t JOIN accounts a ON a.id = t.account_id
     WHERE NOT t.excluded AND NOT a.hidden AND ($1 OR NOT t.pending) AND t.date <= $2`,
    [settings.includePending, today],
  )
  const first = rows[0]?.first ?? null
  if (first === null) return null
  const history = await readHistory()
  const masks = await accountMasks(db)
  const found = findSeries(history, today, masks)
  const repeating = new Set(found.flatMap((one) => one.charges))
  const once = history.filter((charge) => !repeating.has(charge))
  const oneOffs = oneOffsIn(once)
  const rare = new Set(oneOffs)
  return { first, found, oneOffs, everyday: once.filter((charge) => !rare.has(charge)), masks }
}
