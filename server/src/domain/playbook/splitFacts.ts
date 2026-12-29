// What the paycheck split (split.ts) is worked out from, read from stored
// data: the cards and loans owed (splitDebts.ts), essentials and fun money
// (splitSpending.ts), the budget's set-asides, the emergency fund and open goals. Each comes from the module that
// already owns it, so the split says what the Debts, Goals and Savings screens say.
// What a later paycheck needs from this one comes last (keepAhead.ts), as it rests on the rest.

import { debtFreeReserve } from '../savings/debtFreeBy.js'
import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { convertCadence, type Cadence } from '../../lib/periods.js'
import { listBills } from '../bills.js'
import type { SetAside } from '../budget.js'
import { listCategories } from '../categories.js'
import { readFundHome } from '../emergencyGoal.js'
import { findFund, targetFor } from '../emergencyPlan.js'
import { currentEssentials } from '../essentialSpending.js'
import { essentialIdsOf } from '../essentials.js'
import { goalReading, type Goal } from '../goalProgress.js'
import { listGoals } from '../goals.js'
import { getFinancialProfile, type FinancialProfile } from '../profile/profile.js'
import { essentialsFrom } from '../savings/emergency.js'
import { planChoice } from '../savings/planSettings.js'
import { readMonthShape, type MonthShape } from '../savings/monthShape.js'
import type { Settings } from '../settings.js'
import { paycheckShare, type PaycheckPlan, type PlanLine } from './plan.js'
import type { SplitBill, SplitFacts, SplitSetAside } from './split.js'
import { alreadySent, withSent } from './alreadySent.js'
import { splitDebts } from './splitDebts.js'
import { splitSpending, type SpendingInputs } from './splitSpending.js'
import { readKeepAhead } from './keepAhead.js'
import { steadyPaycheck } from './steady.js'

/** The plan's bills, as the split plans them. */
export const splitBills = (lines: PlanLine[]): SplitBill[] =>
  lines
    .filter((line) => line.kind === 'bill')
    .map(({ name, amountCents, dueDate }) => ({ name, amountCents, dueDate }))

/** The pay period and cadences the split shares the plan's view of. */
export interface SplitPeriod {
  plan: PaycheckPlan
  setAsides: SetAside[]
  periodCadence: Cadence
  payCadence: Cadence
  /** Cash already in checking, planned with the paycheck (carried.ts); none when left out. */
  carriedCents?: number
}

/**
 * The emergency fund's shortfalls: of the starter cushion, and of the owner's
 * target (never less than of the starter), with whether anything holds it
 * (emergencyView.ts fundHome).
 * While essential spending is unknown the target is the starter alone.
 */
export function emergencyNeeds(
  profile: Pick<FinancialProfile, 'emergencyFund' | 'monthly' | 'bills'>,
  targetMonths: number,
  goalId: string | null,
  starterCents: number,
  homed: boolean,
): SplitFacts['emergency'] {
  const fund = profile.emergencyFund
  if (fund) {
    const starterShortCents = Math.max(0, starterCents - fund.savedCents)
    const shortCents = Math.max(starterShortCents, fund.shortCents)
    return { goalId, starterShortCents, shortCents, homed }
  }
  const essentials = essentialsFrom(
    profile.monthly.essentialSpendingCents,
    profile.bills.monthlyCents,
  )
  const target = essentials ? targetFor(targetMonths, essentials.cents) : 0
  return {
    goalId,
    starterShortCents: starterCents,
    shortCents: Math.max(starterCents, target),
    homed,
  }
}

/** The goals still being saved for, in the order given, the emergency fund left out. */
export function openGoals(goals: Goal[]): Goal[] {
  const fund = findFund(goals)
  return goals
    .filter((goal) => goal !== fund && goal.remainingCents > 0)
    .filter((goal) => goal.status === 'in_progress' || goal.status === 'past_due')
}

/**
 * The goals as a plan fills them, in the owner's own order (goalRanking.ts):
 * the paycheck, the best move and the months ahead all go down the one list
 * they see and drag.
 */
export const splitGoals = (goals: Goal[]): SplitFacts['goals'] =>
  openGoals(goals).map(({ id, name, remainingCents }) => ({ goalId: id, name, remainingCents }))

/**
 * Usual spending in one pay period beyond the tracked bills: the typical
 * month's everyday spending (profile/income.ts), spread to how often pay
 * comes, and the card interest in it. Null with too little history.
 */
export function everydayPerPaycheck(
  monthly: Pick<FinancialProfile['monthly'], 'everydaySpendingCents' | 'interestCents'>,
  payCadence: Cadence,
): Pick<SpendingInputs, 'everydayCents' | 'interestCents'> {
  const { everydaySpendingCents, interestCents } = monthly
  const share = (monthlyCents: number) => convertCadence(monthlyCents, 'month', payCadence)
  return {
    everydayCents: everydaySpendingCents === null ? null : share(everydaySpendingCents),
    interestCents: share(interestCents ?? 0),
  }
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
      ...(held.forBill && { forBill: held.forBill }),
    }))
}

/**
 * Essentials and fun money for one paycheck, from the budgets
 * (splitSpending.ts). Every tracked bill comes out of its budget, since each
 * is a line of its own in the paycheck it is due in.
 */
async function readSpending(
  db: Db,
  settings: Settings,
  given: Pick<SpendingInputs, 'bills' | 'payCadence' | 'everydayCents' | 'interestCents'>,
): Promise<SplitFacts['spending'] | null> {
  const categories = await listCategories(db)
  const picked = currentEssentials(categories, settings.savingsPlan.essentialCategoryIds)
  const essentialIds = essentialIdsOf(categories, picked)
  return splitSpending({ ...given, categories, essentialIds })
}

/** Everything the split needs, read fresh; null without a paycheck, budgets or a spending history. */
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
  const { payCadence } = period
  const bills = await listBills(db, today)
  const spending = await readSpending(db, settings, {
    ...everydayPerPaycheck(profile.monthly, payCadence),
    bills,
    payCadence,
  })
  if (spending === null) return null
  const goals = await listGoals(db, goalReading(settings, today))
  const fund = findFund(goals)
  const choice = planChoice(settings.savingsPlan)
  const sent = await alreadySent(db, settings, plan, today)
  const debts = withSent(await splitDebts(db, plan.periodStart, plan.nextPayday, today), sent)
  const monthShape: MonthShape = choice.debtFreeBy
    ? await readMonthShape(db, settings, today, payCadence)
    : { costs: [] }
  const facts: SplitFacts = {
    paycheckCents: plan.paycheckCents,
    carriedCents: period.carriedCents ?? 0,
    savedCents: sent.savedCents,
    ...choice,
    bills: splitBills(plan.lines),
    debts,
    spending,
    setAsides: splitSetAsides(period),
    emergency: emergencyNeeds(
      profile,
      settings.savingsPlan.emergencyFundMonths,
      fund?.id ?? null,
      settings.savingsPlan.starterCushionCents,
      (await readFundHome(db, settings, today)).homed,
    ),
    goals: splitGoals(goals),
    debtFreeReserveCents: debtFreeReserve({ ...choice, debts, payCadence, monthShape, today }),
    monthShape,
    keepAhead: null,
  }
  const steady = steadyPaycheck(facts, { bills, payCadence, today })
  const { nextPayday } = plan
  const keepAhead = await readKeepAhead(db, settings, today, { steady, debts, nextPayday })
  return { ...facts, keepAhead }
}
