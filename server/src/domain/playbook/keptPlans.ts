// The paycheck split as it stood when each pay period began (paycheck_plans,
// 044_paycheck_plans.sql). Kept so its amounts hold still while the owner
// follows it: worked out fresh, a card's line would shrink as soon as the
// card was paid, and that step could never show as done.
// A split kept in an older shape (SPLIT_VERSION), or by other plan choices
// than the owner's now (savings/planSettings.ts), is planned again and kept
// in its place.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { PLAN_CHOICES, type PlanChoice } from '../savings/planSettings.js'
import { SPLIT_VERSION, type PaycheckSplit } from './split.js'

/** Whether a kept split still stands: in the current shape, by those plan choices. */
const stands = (split: PaycheckSplit, choice: PlanChoice | null) =>
  split.version === SPLIT_VERSION &&
  (choice === null || PLAN_CHOICES.every((key) => split[key] === choice[key]))

/**
 * The split kept for the pay period starting on that payday; null before one
 * is, or when the kept one no longer stands. A null choice takes any plan,
 * for looking back at a closed pay period as it was.
 */
export async function readKeptSplit(
  db: Db,
  periodStart: IsoDate,
  choice: PlanChoice | null,
): Promise<PaycheckSplit | null> {
  const { rows } = await db.query<{ split: PaycheckSplit }>(
    'SELECT split FROM paycheck_plans WHERE period_start = $1',
    [periodStart],
  )
  const split = rows[0]?.split
  return split && stands(split, choice) ? split : null
}

/**
 * The split kept for the pay period running today, with its dates; null
 * before one is kept, or when the kept one no longer stands.
 */
export async function readCurrentKeptSplit(
  db: Db,
  today: IsoDate,
  choice: PlanChoice,
): Promise<{ periodStart: IsoDate; nextPayday: IsoDate; split: PaycheckSplit } | null> {
  const { rows } = await db.query<{
    periodStart: IsoDate
    nextPayday: IsoDate
    split: PaycheckSplit
  }>(
    `SELECT period_start AS "periodStart", next_payday AS "nextPayday", split
     FROM paycheck_plans WHERE period_start <= $1 AND next_payday > $1
     ORDER BY period_start DESC LIMIT 1`,
    [today],
  )
  const kept = rows[0]
  return kept && stands(kept.split, choice) ? kept : null
}

/** Keeps a pay period's split; one already kept stays unless it is in another shape or by other choices. */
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
          OR paycheck_plans.split->'cardPlan' IS DISTINCT FROM EXCLUDED.split->'cardPlan'
          OR paycheck_plans.split->'payoffOrder' IS DISTINCT FROM EXCLUDED.split->'payoffOrder'
          OR paycheck_plans.split->'starterCushionCents'
             IS DISTINCT FROM EXCLUDED.split->'starterCushionCents'
          OR paycheck_plans.split->'cushionSharePercent'
             IS DISTINCT FROM EXCLUDED.split->'cushionSharePercent'`,
    [period.periodStart, period.nextPayday, JSON.stringify(split)],
  )
}
