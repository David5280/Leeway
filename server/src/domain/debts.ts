// The owner's debts, read from credit card and loan accounts, and the shape
// of the payoff plans for them (payoffPlans.ts works them out).

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { sum } from '../lib/money.js'
import { accountNames } from './accounts.js'
import type { Debt, PayoffPlan } from './payoff.js'

export interface DebtSummary extends Debt {
  /** True when the minimum is unknown and the usual card formula stands in for it. */
  minimumEstimated: boolean
}

/** A debt in the plans, with what they pay down (payoffPlans.ts). */
export interface PlannedDebt extends DebtSummary {
  /** Carried from the latest statement: the part the plans pay down. */
  carriedCents: number
}

/** What is carried in all, and the highest rate any of it is charged. */
export interface Carried {
  carriedCents: number
  carriedAprPercent: number
}

/** Null while every card is paid in full, so nothing is charged interest. */
export function carriedOf(debts: Pick<PlannedDebt, 'carriedCents' | 'aprBps'>[]): Carried | null {
  const charged = debts.filter((debt) => debt.carriedCents > 0)
  if (charged.length === 0) return null
  return {
    carriedCents: sum(charged.map((debt) => debt.carriedCents)),
    carriedAprPercent: Math.max(...charged.map((debt) => debt.aprBps)) / 100,
  }
}

export interface DebtGap {
  id: string
  name: string
  /** What to fill in on the account before this debt can be planned. */
  missing: ('aprPercent' | 'minimumPaymentCents')[]
}

export interface DebtPlans {
  debts: PlannedDebt[]
  /** Debts left out of the plans until their terms are filled in. */
  needsDetails: DebtGap[]
  /** What the minimums come to this month. */
  minimumsCents: number
  avalanche: PayoffPlan & { debtFreeDate: IsoDate | null }
  snowball: PayoffPlan & { debtFreeDate: IsoDate | null }
  minimumsOnly: PayoffPlan & { debtFreeDate: IsoDate | null }
  /** The strategy the owner's money plan pays extra by (savingsPlan.payoffOrder), shown first. */
  chosen: 'avalanche' | 'snowball'
}

interface DebtRow {
  id: string
  name: string
  type: 'credit' | 'loan'
  balanceCents: number
  aprBps: number | null
  minimumCents: number | null
}

/** What a debt needs before it can be planned. A card's minimum can be estimated; a loan's cannot. */
function missingTerms(row: DebtRow): DebtGap['missing'] {
  const missing: DebtGap['missing'] = []
  if (row.aprBps === null) missing.push('aprPercent')
  if (row.type === 'loan' && row.minimumCents === null) missing.push('minimumPaymentCents')
  return missing
}

/**
 * Counted cards and loans with a balance owed, split into plannable debts and
 * gaps. One the bank no longer shares has no current balance to plan from.
 */
export async function listDebts(
  db: Db,
): Promise<{ debts: DebtSummary[]; needsDetails: DebtGap[] }> {
  const { rows } = await db.query<Omit<DebtRow, 'name'>>(
    // The owner's own rate and minimum, else the bank's (accounts.ts reads them the same way).
    `SELECT a.id, a.type, a.balance_cents AS "balanceCents",
       coalesce(a.apr_bps, l.apr_bps) AS "aprBps",
       coalesce(a.minimum_payment_cents, nullif(l.minimum_payment_cents, 0)) AS "minimumCents"
     FROM accounts a LEFT JOIN account_liabilities l ON l.account_id = a.id
     WHERE a.type IN ('credit', 'loan') AND NOT a.hidden AND a.unshared_at IS NULL
       AND a.balance_cents > 0`,
  )
  // Sorted by the name shown, which is worked out here rather than in SQL.
  const names = await accountNames(db)
  const named = rows
    .map((row): DebtRow => ({ ...row, name: names.get(row.id)! }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const debts: DebtSummary[] = []
  const needsDetails: DebtGap[] = []
  for (const row of named) {
    const missing = missingTerms(row)
    if (missing.length > 0) needsDetails.push({ id: row.id, name: row.name, missing })
    else debts.push({ ...row, aprBps: row.aprBps!, minimumEstimated: row.minimumCents === null })
  }
  return { debts, needsDetails }
}
