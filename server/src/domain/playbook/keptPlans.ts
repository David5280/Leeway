// The paycheck split as it stood when each pay period began (paycheck_plans,
// 044_paycheck_plans.sql). Kept so its amounts hold still while the owner
// follows it: worked out fresh, a card's line would shrink as soon as the
// card was paid, and that step could never show as done.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { PaycheckSplit } from './split.js'

/** The split kept for the pay period starting on that payday, or null before one is. */
export async function readKeptSplit(db: Db, periodStart: IsoDate): Promise<PaycheckSplit | null> {
  const { rows } = await db.query<{ split: PaycheckSplit }>(
    'SELECT split FROM paycheck_plans WHERE period_start = $1',
    [periodStart],
  )
  return rows[0]?.split ?? null
}

/** Whether a split is kept for the pay period today falls in. */
export async function hasKeptSplit(db: Db, today: IsoDate): Promise<boolean> {
  const { rows } = await db.query(
    'SELECT 1 FROM paycheck_plans WHERE period_start <= $1 AND next_payday > $1',
    [today],
  )
  return rows.length > 0
}

/** Keeps a pay period's split; the first one kept for the period stays. */
export async function keepSplit(
  db: Db,
  period: { periodStart: IsoDate; nextPayday: IsoDate },
  split: PaycheckSplit,
): Promise<void> {
  await db.query(
    `INSERT INTO paycheck_plans (period_start, next_payday, split) VALUES ($1, $2, $3)
     ON CONFLICT (period_start) DO NOTHING`,
    [period.periodStart, period.nextPayday, JSON.stringify(split)],
  )
}
