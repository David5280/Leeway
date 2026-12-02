// The paycheck split as it stood when each pay period began (paycheck_plans,
// 044_paycheck_plans.sql). Kept so its amounts hold still while the owner
// follows it: worked out fresh, a card's line would shrink as soon as the
// card was paid, and that step could never show as done.
// A split kept in an older shape (SPLIT_VERSION), or by another card plan
// than the owner's now, is planned again and kept in its place.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { CardPlan } from '../settings.js'
import { SPLIT_VERSION, type PaycheckSplit } from './split.js'

/** Whether a kept split still stands: in the current shape, by that card plan. */
const stands = (split: PaycheckSplit, cardPlan: CardPlan | null) =>
  split.version === SPLIT_VERSION && (cardPlan === null || split.cardPlan === cardPlan)

/**
 * The split kept for the pay period starting on that payday; null before one
 * is, or when the kept one no longer stands. A null cardPlan takes any plan,
 * for looking back at a closed pay period as it was.
 */
export async function readKeptSplit(
  db: Db,
  periodStart: IsoDate,
  cardPlan: CardPlan | null,
): Promise<PaycheckSplit | null> {
  const { rows } = await db.query<{ split: PaycheckSplit }>(
    'SELECT split FROM paycheck_plans WHERE period_start = $1',
    [periodStart],
  )
  const split = rows[0]?.split
  return split && stands(split, cardPlan) ? split : null
}

/** Keeps a pay period's split; one already kept stays unless it is in another shape or card plan. */
export async function keepSplit(
  db: Db,
  period: { periodStart: IsoDate; nextPayday: IsoDate },
  split: PaycheckSplit,
): Promise<void> {
  await db.query(
    `INSERT INTO paycheck_plans (period_start, next_payday, split) VALUES ($1, $2, $3)
     ON CONFLICT (period_start) DO UPDATE
       SET next_payday = EXCLUDED.next_payday, split = EXCLUDED.split, created_at = now()
       WHERE paycheck_plans.split->'version' IS DISTINCT FROM EXCLUDED.split->'version'
          OR paycheck_plans.split->'cardPlan' IS DISTINCT FROM EXCLUDED.split->'cardPlan'`,
    [period.periodStart, period.nextPayday, JSON.stringify(split)],
  )
}
