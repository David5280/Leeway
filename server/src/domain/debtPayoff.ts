// The payoff plans for the owner's debts, paced by their own money plan
// unless they ask what a different extra would do, with the date that plan
// clears the cards: the one debt-free date Home, the Debts page, the Cards
// page, the check-in and the assistant all give. Planning only: nothing pays.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import type { DebtPlans } from './debts.js'
import { debtPlans } from './payoffPlans.js'
import { beyondMinimums, costsWithin, type YearlyCost } from './retirement/freeMoney.js'
import type { MonthShape } from './savings/monthShape.js'
import { readYourPlan, type YourPlan } from './savings/moneyPlan.js'
import type { CardOutlook } from './savings/planOutlook.js'
import type { CardPlan } from './savings/planSettings.js'
import type { Settings } from './settings.js'

/** When the owner's own plan clears the cards worth paying down early. */
export interface PlanDate {
  cardPlan: CardPlan
  /** Null when the plan never gets there within 50 years. */
  debtFreeDate: IsoDate | null
  months: number | null
  totalInterestCents: number
  /** What the plan pays the cards this month, minimums included. */
  monthlyPaymentCents: number
  /** The yearly costs it pays before that date, which move it. */
  costs: YearlyCost[]
}

export interface DebtPayoff extends DebtPlans {
  /** The extra a month over the minimums the plans pay: the one asked for, else the money plan's. */
  extraCents: number
  /** The owner's own plan; null without a money plan, or with no card worth paying down early. */
  yourPlan: PlanDate | null
}

/** The date the owner's plan clears the cards, when it plans any. Pure. */
export function planDate(plan: (CardOutlook & Pick<YourPlan, 'costs'>) | null): PlanDate | null {
  if (!plan || plan.debts.length === 0) return null
  return {
    cardPlan: plan.cardPlan,
    debtFreeDate: plan.debtFreeDate,
    months: plan.months,
    totalInterestCents: plan.totalInterestCents,
    monthlyPaymentCents: plan.firstMonthCents,
    costs: costsWithin(plan.costs, plan.months),
  }
}

/** What the months ahead go by with no money plan: the extra alone. */
const NO_PLAN: Pick<YourPlan, 'minimumsCents' | 'endings' | keyof MonthShape> = {
  ...{ minimumsCents: 0, endings: [], costs: [] },
}

/**
 * The payoff plans at `extraCents` over the minimums, or, when none is
 * given, at the extra the owner's money plan pays this month, so the plan
 * their payoff order picks lands on the date their money plan does.
 */
export async function debtPayoff(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
  extraCents?: number,
): Promise<DebtPayoff> {
  const plan = await readYourPlan(db, settings, today, now)
  const extra = extraCents ?? plan?.extraCents ?? 0
  // Loans that end change what a month has, and so do yearly costs, unless the extra is one the owner names.
  const { minimumsCents, endings, costs, firstMonth } = plan ?? NO_PLAN
  const free = {
    ...{ monthlyCents: extra + minimumsCents, endings },
    costs: extraCents === undefined ? costs : [],
    firstMonth,
  }
  const extraIn = beyondMinimums(free, minimumsCents)
  const { payoffOrder } = settings.savingsPlan
  const plans = await debtPlans(db, extraIn, today, payoffOrder, plan?.debtsLeft, firstMonth)
  return { ...plans, extraCents: extra, yourPlan: planDate(plan) }
}
