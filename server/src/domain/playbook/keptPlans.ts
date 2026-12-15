// The paycheck split as it stood when each pay period began (paycheck_plans,
// 044_paycheck_plans.sql). Kept so its amounts hold still while the owner
// follows it: worked out fresh, a card's line would shrink as soon as the
// card was paid, and that step could never show as done.
// A split kept in an older shape (SPLIT_VERSION), by other plan choices than
// the owner's now (savings/planSettings.ts), or before a bill due this pay
// period was added or changed, is planned again and kept in its place.
// Amounts hold still, but names and interest never do: a card renamed since
// is read by its name now, the one every other screen gives it
// (accountName.ts), and what it costs in interest at its balance now
// (cardInterest.ts), the figure Accounts and the card pages give.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { listAccounts } from '../accounts.js'
import { cardInterest, type InterestAccount } from '../cardInterest.js'
import {
  PLAN_CHOICES,
  planChoice,
  savingsPlanSchema,
  type PlanChoice,
} from '../savings/planSettings.js'
import { SPLIT_VERSION, type PaycheckSplit, type SplitBill } from './split.js'

/** The choices a split kept before a choice existed was made by: that choice's default. */
const DEFAULT_CHOICE = planChoice(savingsPlanSchema.parse({}))

/** A bill as a split plans it, by when it is due, how much and its name. */
const billKey = (bill: SplitBill) => `${bill.dueDate}|${bill.amountCents}|${bill.name}`

/** Whether a split was planned with exactly these bills: none added, dropped or changed since. */
export function sameBills(split: PaycheckSplit, bills: SplitBill[]): boolean {
  const planned = split.lines
    .filter((line) => line.kind === 'bill')
    .map((line) =>
      billKey({ name: line.label, amountCents: line.amountCents, dueDate: line.dueDate }),
    )
    .sort()
  const now = bills.map(billKey).sort()
  return planned.length === now.length && planned.every((key, i) => key === now[i])
}

/**
 * Whether a kept split still stands: in the current shape, by those plan
 * choices, and with those bills. A null choice or null bills takes any.
 */
export const stands = (
  split: PaycheckSplit,
  choice: PlanChoice | null,
  bills: SplitBill[] | null = null,
) =>
  split.version === SPLIT_VERSION &&
  (choice === null ||
    PLAN_CHOICES.every(
      (key) => ((split as Partial<PlanChoice>)[key] ?? DEFAULT_CHOICE[key]) === choice[key],
    )) &&
  (bills === null || sameBills(split, bills))

/** The split kept for the pay period starting on that payday, as kept, with the payday it ends on. */
export async function readKept(
  db: Db,
  periodStart: IsoDate,
): Promise<{ nextPayday: IsoDate; split: PaycheckSplit } | null> {
  const { rows } = await db.query<{ nextPayday: IsoDate; split: PaycheckSplit }>(
    'SELECT next_payday AS "nextPayday", split FROM paycheck_plans WHERE period_start = $1',
    [periodStart],
  )
  const row = rows[0]
  // Splits kept before cash carried in was planned (version 5 and older) carried none.
  return row ? { ...row, split: { ...row.split, carriedCents: row.split.carriedCents ?? 0 } } : null
}

/**
 * The split kept for the pay period starting on that payday; null before one
 * is, or when the kept one no longer stands. A null choice takes any plan,
 * and null bills any bills, for looking back at a closed pay period as it was.
 */
export async function readKeptSplit(
  db: Db,
  periodStart: IsoDate,
  choice: PlanChoice | null,
  bills: SplitBill[] | null = null,
): Promise<PaycheckSplit | null> {
  const split = (await readKept(db, periodStart))?.split
  if (!split || !stands(split, choice, bills)) return null
  return asNow(db, split)
}

/** The split with its card and loan lines as their accounts are now (see the top of this file). */
async function asNow(db: Db, split: PaycheckSplit): Promise<PaycheckSplit> {
  const accounts = await listAccounts(db)
  const names = new Map(accounts.map((account) => [account.id, account.name]))
  return interestNow(named(split, names), accounts)
}

/**
 * The split with each card line's interest at the card's balance now; a line
 * planned to cost none (a statement paid in full) still costs none. Pure.
 */
export function interestNow(
  split: PaycheckSplit,
  accounts: readonly InterestAccount[],
): PaycheckSplit {
  const costs = new Map(accounts.map((account) => [account.id, cardInterest(account)]))
  const lines = split.lines.map((line) => {
    const now = line.accountId === null ? null : costs.get(line.accountId)?.monthlyInterestCents
    return line.interestCents > 0 && typeof now === 'number'
      ? { ...line, interestCents: now }
      : line
  })
  return { ...split, lines }
}

/** The split with each card or loan line named as its account is now; one since removed keeps its name. */
export function named(split: PaycheckSplit, names: ReadonlyMap<string, string>): PaycheckSplit {
  const lines = split.lines.map((line) => {
    const name = line.accountId === null ? undefined : names.get(line.accountId)
    return name ? { ...line, label: name } : line
  })
  return { ...split, lines }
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
  if (!kept || !stands(kept.split, choice)) return null
  return { ...kept, split: await asNow(db, kept.split) }
}

/** Keeps a pay period's split in place of any kept before: the caller has found the old one no longer stands. */
export async function keepSplit(
  db: Db,
  period: { periodStart: IsoDate; nextPayday: IsoDate },
  split: PaycheckSplit,
): Promise<void> {
  await db.query(
    `INSERT INTO paycheck_plans (period_start, next_payday, split) VALUES ($1, $2, $3)
     ON CONFLICT (period_start) DO UPDATE
       SET next_payday = EXCLUDED.next_payday, split = EXCLUDED.split, created_at = now()`,
    [period.periodStart, period.nextPayday, JSON.stringify(split)],
  )
}
