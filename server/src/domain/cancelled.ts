// Repeating charges the owner says they cancelled, by merchant key: never
// suggested as a bill again, and watched in case one charges after all
// (leaks/chargedAgain.ts). Said on a charge found in the history
// (untrackedRecurring.ts) or on a tracked bill (cancelBill.ts). Leeway cancels
// nothing itself.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'

/** The day each was cancelled, by merchant key. */
export type Cancelled = ReadonlyMap<string, IsoDate>

export async function readCancelled(db: Db): Promise<Cancelled> {
  const { rows } = await db.query<{ key: string; on: IsoDate }>(
    `SELECT merchant_key AS key, cancelled_on AS "on" FROM dismissed_recurring
     WHERE cancelled_on IS NOT NULL`,
  )
  return new Map(rows.map(({ key, on }) => [key, on]))
}

export async function markCancelled(db: Db, keys: string[], today: IsoDate): Promise<void> {
  await db.query(
    `INSERT INTO dismissed_recurring (merchant_key, cancelled_on) SELECT unnest($1::text[]), $2
     ON CONFLICT (merchant_key) DO UPDATE SET cancelled_on = EXCLUDED.cancelled_on`,
    [keys, today],
  )
}
