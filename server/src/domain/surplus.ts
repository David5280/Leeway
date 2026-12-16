// What a usual month leaves over: a typical month's pay from the employers
// paying now, less typical spending (both from profile/income.ts). The money
// in and out chart shows it a month; when_can_i_afford reads it in the budget
// period's terms, to save toward a purchase.
//
// It used to be filed income less spending over the last three periods, so
// money from family through Venmo and a tax refund, filed as income, read as
// a surplus that was never there.

import type { Db } from '../db/pool.js'
import { cadenceOf, convertCadence } from '../lib/periods.js'
import { currentPeriod } from './budgetReport.js'
import { typicalMonth, type MonthlyAverages } from './profile/income.js'
import { periodConfig, type Settings } from './settings.js'

/** A usual month: its pay, its spending and what the two leave over. */
export interface UsualMonth {
  payCents: number
  spentCents: number
  /** Pay less spending, below zero when more goes out than comes in. */
  keptCents: number
  /** True while the pay is a cautious estimate (an employer's cadence is unconfirmed). */
  payEstimated: boolean
}

/**
 * A typical month's pay, spending and what is kept. Null while no employer
 * is paying, or with too little history to call a month typical: there is
 * nothing honest to go on.
 */
export function usualMonth(
  monthly: Pick<MonthlyAverages, 'incomeCents' | 'incomeEstimated' | 'spendingCents'>,
): UsualMonth | null {
  const { incomeCents: payCents, spendingCents: spentCents } = monthly
  if (payCents === null || spentCents === null) return null
  return {
    payCents,
    spentCents,
    keptCents: payCents - spentCents,
    payEstimated: monthly.incomeEstimated,
  }
}

/** What a usual month keeps, as a budget period's share; null as usualMonth is. */
export function surplusPerPeriod(
  monthly: Pick<MonthlyAverages, 'incomeCents' | 'incomeEstimated' | 'spendingCents'>,
  settings: Settings,
): number | null {
  const usual = usualMonth(monthly)
  if (usual === null) return null
  return convertCadence(usual.keptCents, 'month', cadenceOf(periodConfig(settings)))
}

/** The usual month as of now, for the money in and out chart. */
export async function typicalUsualMonth(
  db: Db,
  settings: Settings,
  now: Date,
): Promise<UsualMonth | null> {
  const { monthly } = await typicalMonth(db, settings, currentPeriod(settings, now).today)
  return usualMonth(monthly)
}

/** The surplus a typical budget period leaves, read as of now, and whether its pay is an estimate. */
export async function typicalSurplus(
  db: Db,
  settings: Settings,
  now: Date,
): Promise<{ cents: number | null; estimate: boolean }> {
  const { monthly } = await typicalMonth(db, settings, currentPeriod(settings, now).today)
  return { cents: surplusPerPeriod(monthly, settings), estimate: monthly.incomeEstimated }
}
