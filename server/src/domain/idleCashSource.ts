// Reads what the idle cash check needs (idleCash.ts) from stored data: the
// cash in checking, payday and the bills due by then, all from the cash flow
// so the two cards always agree; what the cards owe, everyday spending a day
// from the typical month (profile/income.ts), whether any account is
// overdrawn, and whether safe to spend is tight. Each step is its own small function so the rules
// can be tested without a database.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { DAYS_PER_MONTH } from '../lib/periods.js'
import { isCounted } from './accountSharing.js'
import { listAccounts, type Account } from './accounts.js'
import { alertsFor } from './alerts.js'
import type { BudgetSummary } from './budget.js'
import { budgetSummary } from './budgetReport.js'
import { getCashFlow, type CashFlow } from './cashFlow.js'
import { checkIdleCash, type IdleCash } from './idleCash.js'
import { typicalMonth } from './profile/income.js'
import type { Settings } from './settings.js'

/** What counted credit cards owe. A card in credit (a negative balance) owes nothing. */
export function cardsOwed(accounts: Account[]): number {
  return accounts
    .filter((account) => isCounted(account) && account.kind === 'credit_card')
    .reduce((sum, account) => sum + Math.max(0, account.balanceCents ?? 0), 0)
}

/** Whether any account is overdrawn, as the overdrawn alert reads it. */
export function anyOverdrawn(accounts: Account[], settings: Settings): boolean {
  return alertsFor(accounts, [], settings).some((alert) => alert.kind === 'overdrawn')
}

/**
 * Whether safe to spend is tight: the cash flow is short of the bills due by
 * payday, or the budgets are spent to (or past) what they allow.
 */
export function isTight(
  flow: Pick<CashFlow, 'shortfallCents'>,
  totals: Pick<BudgetSummary['totals'], 'budgetedCents' | 'leewayCents'>,
): boolean {
  return flow.shortfallCents > 0 || (totals.budgetedCents > 0 && totals.leewayCents <= 0)
}

/** Everyday spending a day: the typical month's (profile/income.ts), so every screen agrees. */
export function dailySpend(everydayMonthlyCents: number | null): number | null {
  return everydayMonthlyCents === null ? null : Math.round(everydayMonthlyCents / DAYS_PER_MONTH)
}

/** Whether checking holds cash that could earn more in savings, worked out now. */
export async function getIdleCash(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<IdleCash> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const flow = await getCashFlow(db, settings, today)
  const accounts = await listAccounts(db)
  const { monthly } = await typicalMonth(db, settings, today)
  const budget = await budgetSummary(db, settings, now)
  return checkIdleCash({
    checkingCents: flow.cashCents,
    cashKnown: flow.cashKnown,
    // Payday's own bills included: pay can land after a bill drawn the same day.
    // Every bill is held back, even one a card pays whose balance is also kept
    // back (cardsOwed): deliberate, as counting it twice errs safe.
    billsCents: flow.billsDueCents,
    cardsOwedCents: cardsOwed(accounts),
    dailySpendCents: dailySpend(monthly.everydaySpendingCents),
    daysToSpend: flow.daysToSpend,
    nextPayday: flow.nextPayday,
    paydayKnown: flow.paydaySource !== 'period_end',
    overdrawn: anyOverdrawn(accounts, settings),
    tight: isTight(flow, budget.totals),
  })
}
