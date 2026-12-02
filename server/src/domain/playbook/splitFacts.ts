// What the paycheck split (split.ts) is worked out from, read from stored
// data: the cards and loans owed (splitDebts.ts), usual spending, the budget's
// set-asides, the emergency fund and open goals. Each comes from the module that
// already owns it, so the split says what the Debts, Goals and Savings screens say.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { convertCadence, type Cadence } from '../../lib/periods.js'
import type { SetAside } from '../budget.js'
import { findFund, FIRST_STEP_MONTHS, targetFor } from '../emergencyPlan.js'
import { goalReading, type Goal } from '../goalProgress.js'
import { listGoals } from '../goals.js'
import { getFinancialProfile, type FinancialProfile } from '../profile/profile.js'
import { essentialsFrom } from '../savings/emergency.js'
import type { Settings } from '../settings.js'
import { byUrgency } from './suggestions.js'
import { paycheckShare, type PaycheckPlan } from './plan.js'
import type { SplitFacts, SplitSetAside } from './split.js'
import { splitDebts } from './splitDebts.js'

/** The pay period and cadences the split shares the plan's view of. */
export interface SplitPeriod {
  plan: PaycheckPlan
  setAsides: SetAside[]
  periodCadence: Cadence
  payCadence: Cadence
}

/**
 * The emergency fund's shortfalls: of one month of essentials, and of the
 * owner's target. Before there is any savings account the fund holds nothing,
 * so both are the whole amount. Null while essential spending is unknown.
 */
export function emergencyNeeds(
  profile: Pick<FinancialProfile, 'emergencyFund' | 'monthly' | 'bills'>,
  targetMonths: number,
  goalId: string | null,
): SplitFacts['emergency'] {
  const fund = profile.emergencyFund
  if (fund) {
    const starter = targetFor(FIRST_STEP_MONTHS, fund.monthlyEssentialsCents)
    return {
      goalId,
      starterShortCents: Math.max(0, starter - fund.savedCents),
      shortCents: fund.shortCents,
    }
  }
  const essentials = essentialsFrom(
    profile.monthly.essentialSpendingCents,
    profile.bills.monthlyCents,
  )
  if (!essentials) return null
  return {
    goalId,
    starterShortCents: targetFor(FIRST_STEP_MONTHS, essentials.cents),
    shortCents: targetFor(targetMonths, essentials.cents),
  }
}

/** Open goals other than the emergency fund, most pressing first. */
export function splitGoals(goals: Goal[]): SplitFacts['goals'] {
  const fund = findFund(goals)
  return goals
    .filter((goal) => goal !== fund && goal.remainingCents > 0)
    .filter((goal) => goal.status === 'in_progress' || goal.status === 'past_due')
    .sort(byUrgency)
    .map((goal) => ({ goalId: goal.id, name: goal.name, remainingCents: goal.remainingCents }))
}

/**
 * Usual spending in one pay period beyond the tracked bills: a typical
 * month's spending (cards included, card payments and transfers left out),
 * less the bills, spread to how often pay comes. Null with too little history.
 */
export function everydayPerPaycheck(
  monthly: Pick<FinancialProfile['monthly'], 'spendingCents'>,
  billsMonthlyCents: number,
  payCadence: Cadence,
): number | null {
  if (monthly.spendingCents === null) return null
  const beyondBills = Math.max(0, monthly.spendingCents - billsMonthlyCents)
  return convertCadence(beyondBills, 'month', payCadence)
}

/** What the budget holds back, as one paycheck's share each; none that holds nothing. */
export function splitSetAsides(period: Omit<SplitPeriod, 'plan'>): SplitSetAside[] {
  return period.setAsides
    .filter((held) => held.amountCents > 0)
    .map((held) => ({
      goalId: held.goalId,
      name: held.name,
      amountCents: paycheckShare(held, period),
      kind: held.kind === 'sinking_fund' ? 'sinking_fund' : 'set_aside',
    }))
}

/** Everything the split needs, read fresh; null without a paycheck or a spending history. */
export async function readSplitFacts(
  db: Db,
  settings: Settings,
  today: IsoDate,
  period: SplitPeriod,
): Promise<SplitFacts | null> {
  const { plan } = period
  if (plan.paycheckCents === null) return null
  // One at a time: db may be a transaction's client, which runs one query at once.
  const profile = await getFinancialProfile(db, settings, today)
  const everydayCents = everydayPerPaycheck(
    profile.monthly,
    profile.bills.monthlyCents,
    period.payCadence,
  )
  if (everydayCents === null) return null
  const goals = await listGoals(db, goalReading(settings, today))
  const fund = findFund(goals)
  return {
    paycheckCents: plan.paycheckCents,
    bills: plan.lines
      .filter((line) => line.kind === 'bill')
      .map(({ name, amountCents, dueDate }) => ({ name, amountCents, dueDate })),
    debts: await splitDebts(db, plan.periodStart, plan.nextPayday),
    everydayCents,
    setAsides: splitSetAsides(period),
    emergency: emergencyNeeds(profile, settings.savingsPlan.emergencyFundMonths, fund?.id ?? null),
    goals: splitGoals(goals),
  }
}
