// Heads up rows hidden from the home screen that are not account alerts: a
// bank to reconnect, a budget over or on pace to be, transactions to sort.
// The home screen names each by a key of its own, and a hide lasts a day
// (RESURFACE_AFTER_MS), the same as an account alert's condition, then the
// row shows again if it still holds. A row whose key changes, like a budget
// going from on pace to over, is a new row and shows at once.

import type { Db } from '../../db/pool.js'
import { RESURFACE_AFTER_MS } from './inbox.js'

/** A home row's key: lower-case letters, digits and dashes, as the home screen makes them. */
export const HOME_ITEM_KEY = /^[a-z0-9-]{1,100}$/

/** The day back from now: a hide from before then has run its course. */
const cutoff = (now: Date) => new Date(now.getTime() - RESURFACE_AFTER_MS)

/** The keys hidden from home within the last day. */
export async function hiddenHomeItems(db: Db, now: Date): Promise<string[]> {
  const { rows } = await db.query<{ key: string }>(
    'SELECT key FROM home_item_hides WHERE hidden_at >= $1 ORDER BY key',
    [cutoff(now)],
  )
  return rows.map((row) => row.key)
}

/**
 * Hides a row from home for a day; hiding it again starts the day over. Hides
 * that have run their day are dropped here, so the table never grows.
 */
export async function hideHomeItem(db: Db, key: string, now: Date): Promise<void> {
  await db.query('DELETE FROM home_item_hides WHERE hidden_at < $1', [cutoff(now)])
  await db.query(
    `INSERT INTO home_item_hides (key, hidden_at) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET hidden_at = excluded.hidden_at`,
    [key, now],
  )
}
