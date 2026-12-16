// How each card plan plays out over the months ahead: when the cards are
// paid off and what they cost in interest, if pay, bills and budgets stay
// as they are and new card charges are paid off each month. Pure: the money
// free each month and the debts come in (savings/moneyPlan.ts reads them).
//
//   - minimums: only the minimums, which fall as the balances do;
//   - statement: every free dollar goes to the cards until they are clear;
//   - split: the same, except that while the starter cushion fills, the
//     owner's share of the free money goes to it instead.
//
// Debts at a low rate (split.ts's LOW_RATE_BPS) are left out: every plan
// pays them on schedule, so they change nothing between the three.

import type { IsoDate } from '../../lib/dates.js'
import {
  carriedDebt,
  MAX_MONTHS,
  payoffMonth,
  planPayoff,
  startingMinimums,
  type Debt,
  type DebtOutcome,
} from '../payoff.js'
import { LOW_RATE_BPS, type SplitDebt } from '../playbook/split.js'
import type { CardPlan, PayoffOrder } from './planSettings.js'

export interface OutlookFacts {
  debts: SplitDebt[]
  /** What a month leaves for cards, the cushion, goals and savings, after bills, essentials, fun money and set-asides. */
  freeMonthlyCents: number
  /** What the starter cushion is still short of. */
  cushionShortCents: number
  cushionSharePercent: number
  payoffOrder: PayoffOrder
  today: IsoDate
}

export interface CardOutcome extends DebtOutcome {
  /** When it is paid off; null when the plan never gets there within 50 years. */
  paidOffDate: IsoDate | null
}

export interface CardOutlook {
  cardPlan: CardPlan
  /** Months until every card is paid off; null when the plan never gets there within 50 years. */
  months: number | null
  debtFreeDate: IsoDate | null
  totalInterestCents: number
  /** Interest this plan saves against paying only the minimums. */
  interestSavedCents: number
  /** Paid to the cards in the first month, minimums included. */
  firstMonthCents: number
  /** Each card, in the order it is paid off. */
  debts: CardOutcome[]
  /**
   * What is owed in all at the start and after each month, over the months
   * every plan's chart shares (chartMonths): the last entry is 0 once the
   * plan is done within them.
   */
  owedByMonth: number[]
}

/** The shortest and longest stretch the plans' chart covers, in months. */
export const CHART_MONTHS = { least: 24, most: 120 } as const

/**
 * The months the plans' chart covers: until the slower of the two plans that
 * pay down early (their months, null for never) is done, so both end on it, at least two years so a quick
 * payoff reads as quick, and at most ten (minimums alone can run for decades).
 */
export function chartMonths(paying: readonly (number | null)[]): number {
  const slowest = Math.max(...paying.map((months) => months ?? MAX_MONTHS))
  return Math.min(CHART_MONTHS.most, Math.max(CHART_MONTHS.least, slowest))
}

/** Whether a debt is worth paying down early, so the plans differ on it. */
export const inOutlook = (debt: SplitDebt) =>
  (debt.aprBps ?? 0) >= LOW_RATE_BPS && debt.paydownCents > 0

/** The debts worth paying down early, as the payoff simulator takes them. */
export function payoffDebts(debts: SplitDebt[]): Debt[] {
  return debts.filter(inOutlook).map((debt) =>
    carriedDebt(
      {
        id: debt.accountId,
        name: debt.name,
        type: 'credit',
        aprBps: debt.aprBps!,
        minimumCents: null,
      },
      debt.paydownCents,
    ),
  )
}

/**
 * The extra beyond the minimums in a given month, while the cushion takes
 * its share of the free money until it is full. Worked out from the month
 * alone, so the simulator may ask for any month in any order.
 */
export function extraWithCushion(
  poolCents: number,
  cushionShortCents: number,
  sharePercent: number,
): (month: number) => number {
  const take = Math.floor((poolCents * sharePercent) / 100)
  return (month) => {
    const filled = Math.min(cushionShortCents, take * (month - 1))
    return poolCents - Math.min(take, cushionShortCents - filled)
  }
}

/** The three card plans' outlooks, minimums first. */
export function cardOutlooks(facts: OutlookFacts): CardOutlook[] {
  const debts = payoffDebts(facts.debts)
  const strategy = facts.payoffOrder === 'rate' ? 'avalanche' : 'snowball'
  const pool = Math.max(0, facts.freeMonthlyCents - startingMinimums(debts))
  const minimums = planPayoff(debts, 0, 'minimums')
  const plans = {
    minimums,
    statement: planPayoff(debts, pool, strategy),
    split: planPayoff(
      debts,
      extraWithCushion(pool, facts.cushionShortCents, facts.cushionSharePercent),
      strategy,
    ),
  }
  const dateIn = (months: number | null) => payoffMonth(facts.today, months)
  const shown = chartMonths([plans.statement.months, plans.split.months])
  return (['minimums', 'statement', 'split'] as const).map((cardPlan) => {
    const plan = plans[cardPlan]
    return {
      cardPlan,
      months: plan.months,
      debtFreeDate: dateIn(plan.months),
      totalInterestCents: plan.totalInterestCents,
      interestSavedCents: Math.max(0, minimums.totalInterestCents - plan.totalInterestCents),
      firstMonthCents: plan.monthlyPaymentCents,
      debts: plan.debts.map((debt) => ({ ...debt, paidOffDate: dateIn(debt.months) })),
      owedByMonth: plan.owedByMonth.slice(0, shown + 1),
    }
  })
}
