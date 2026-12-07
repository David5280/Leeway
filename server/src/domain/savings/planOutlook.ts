// How each card plan plays out over the months ahead: when the cards are
// paid off and what they cost in interest, if pay, bills and budgets stay
// as they are and new card charges are paid off each month. Pure: the money
// free each month and the debts come in (savings/moneyPlan.ts reads them).
//
//   - minimums: only the minimums, which fall as the balances do;
//   - statement: every free dollar goes to the cards until they are clear;
//   - fastest: the same, except that while the starter cushion fills, the
//     owner's share of the free money goes to it instead.
//
// Debts at a low rate (split.ts's LOW_RATE_BPS) are left out: every plan
// pays them on schedule, so they change nothing between the three.

import { addMonths, type IsoDate } from '../../lib/dates.js'
import { planPayoff, startingMinimums, type Debt, type DebtOutcome } from '../payoff.js'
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
}

/** Whether a debt is worth paying down early, so the plans differ on it. */
export const inOutlook = (debt: SplitDebt) =>
  (debt.aprBps ?? 0) >= LOW_RATE_BPS && debt.paydownCents > 0

/** The debts worth paying down early, as the payoff simulator takes them. */
function payoffDebts(debts: SplitDebt[]): Debt[] {
  return debts.filter(inOutlook).map((debt) => ({
    id: debt.accountId,
    name: debt.name,
    type: 'credit',
    balanceCents: debt.paydownCents,
    aprBps: debt.aprBps!,
    // The usual card minimum (1% plus interest, at least $25), which falls
    // with the balance: a fixed minimum would flatter paying only that.
    minimumCents: null,
  }))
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
    fastest: planPayoff(
      debts,
      extraWithCushion(pool, facts.cushionShortCents, facts.cushionSharePercent),
      strategy,
    ),
  }
  const dateIn = (months: number | null) =>
    months === null ? null : addMonths(facts.today, months)
  return (['minimums', 'statement', 'fastest'] as const).map((cardPlan) => {
    const plan = plans[cardPlan]
    return {
      cardPlan,
      months: plan.months,
      debtFreeDate: dateIn(plan.months),
      totalInterestCents: plan.totalInterestCents,
      interestSavedCents: Math.max(0, minimums.totalInterestCents - plan.totalInterestCents),
      firstMonthCents: plan.monthlyPaymentCents,
      debts: plan.debts.map((debt) => ({ ...debt, paidOffDate: dateIn(debt.months) })),
    }
  })
}
