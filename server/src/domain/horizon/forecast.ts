// What the months ahead come to in a few figures, small enough to keep: the
// month each entry in the owner's list is done, on the plan and at the usual
// pace, with what those dates rest on. Pure, and shared with the web app, so
// what was kept (forecastDays.ts) and what is shown today compare like for like.

import type { IsoDate } from '../../lib/dates.js'
import { payoffMonth } from '../payoff.js'
import { owedNow } from '../savings/planOutlook.js'
import type { Ahead } from './ahead.js'
import type { Horizon } from './read.js'

/** The month each entry in the owner's list is done, by its id (CARDS for the debts), as its first day; null for over 50 years. */
export type DoneMonths = Record<string, IsoDate | null>

export interface Forecast {
  /** Owed on the debts worth paying early, before that day's payment. */
  owedCents: number
  /** Free each month as the budgets have it. */
  planMonthlyCents: number
  plan: DoneMonths
  /** What a usual month really left; null when it could not be told. */
  usualMonthlyCents: number | null
  /** Null with no usual month, or one that leaves nothing. */
  usual: DoneMonths | null
}

export interface ForecastDay extends Forecast {
  day: IsoDate
}

const doneMonths = (today: IsoDate, { doneIn }: Ahead): DoneMonths =>
  Object.fromEntries(Object.entries(doneIn).map(([id, months]) => [id, payoffMonth(today, months)]))

/** What the months ahead look like today; null with nothing to plan from. Pure. */
export function forecastOf({ today, ahead }: Pick<Horizon, 'today' | 'ahead'>): Forecast | null {
  if (!ahead) return null
  const { facts, plan, usual } = ahead
  const owed = owedNow(facts.debts, facts.payoffOrder)
  return {
    owedCents: owed.reduce((sum, debt) => sum + debt.balanceCents, 0),
    planMonthlyCents: facts.monthlyCents,
    plan: doneMonths(today, plan),
    usualMonthlyCents: usual?.monthlyCents ?? null,
    usual: usual?.plan ? doneMonths(today, usual.plan) : null,
  }
}
