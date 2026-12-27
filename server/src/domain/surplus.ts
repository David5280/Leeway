// What a usual month leaves over: a typical month's pay from the employers
// paying now (profile/income.ts), less what the owner lives on with the whole
// year counted (living.ts) and card interest. The money in and out chart shows
// it a month; when_can_i_afford reads it in the budget period's terms, to save
// toward a purchase.
//
// It used to be filed income less spending over the last three periods, so
// money from family through Venmo and a tax refund, filed as income, read as
// a surplus that was never there.

import type { Db } from '../db/pool.js'
import { cadenceOf, convertCadence } from '../lib/periods.js'
import { currentPeriod } from './budgetReport.js'
import { readLiving, type Living } from './living.js'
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
 * A usual month's pay, spending and what is kept. Null while no employer is
 * paying, or with too little history to call a month usual: there is nothing
 * honest to go on.
 */
export function usualMonth(
  { incomeCents, incomeEstimated }: Pick<MonthlyAverages, 'incomeCents' | 'incomeEstimated'>,
  living: Pick<Living, 'totalCents' | 'interestCents'> | null,
): UsualMonth | null {
  if (incomeCents === null || living === null) return null
  const spentCents = living.totalCents + living.interestCents
  return {
    payCents: incomeCents,
    spentCents,
    keptCents: incomeCents - spentCents,
    payEstimated: incomeEstimated,
  }
}

/** The usual month as of now, for the money in and out chart. */
export async function readUsualMonth(
  db: Db,
  settings: Settings,
  now: Date,
): Promise<UsualMonth | null> {
  const { today } = currentPeriod(settings, now)
  const month = await typicalMonth(db, settings, today)
  return usualMonth(month.monthly, await readLiving(db, settings, month, today))
}

/** What a usual month keeps, as a budget period's share; null when there is no usual month. */
export function surplusPerPeriod(usual: UsualMonth | null, settings: Settings): number | null {
  return usual && convertCadence(usual.keptCents, 'month', cadenceOf(periodConfig(settings)))
}
