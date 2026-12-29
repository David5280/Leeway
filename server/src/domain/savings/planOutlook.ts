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
// Each starts from what is owed now, less what the plan still sends to the
// cards today (sentToday.ts): a payment about to be made is not left out of
// the date it brings nearer.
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
  strategyFor,
  type Debt,
  type DebtOutcome,
  type PayoffRun,
} from '../payoff.js'
import { LOW_RATE_BPS, type SplitDebt } from '../playbook/split.js'
import { debtsAfter } from '../playbook/debtsAfter.js'
import { freeByMonth, type FreeMoney } from '../retirement/freeMoney.js'
import { CARD_PLANS, type CardPlan, type PayoffOrder } from './planSettings.js'
import type { SentToday } from './sentToday.js'

export interface OutlookFacts {
  debts: SplitDebt[]
  /** What a month leaves for cards, the cushion, goals and savings, after bills, essentials, fun money and set-asides. */
  free: FreeMoney
  /** What the starter cushion is still short of. */
  cushionShortCents: number
  cushionSharePercent: number
  payoffOrder: PayoffOrder
  /** What each plan still sends from the money that is here now. */
  sent: Record<CardPlan, SentToday>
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
  /** Each card, in the order it is paid off; the ones today's payment clears come first, at 0 months. */
  debts: CardOutcome[]
  /**
   * What is owed in all now, before today's payment, and after each month,
   * over the months every plan's chart shares (chartMonths): the last entry
   * is 0 once the plan is done within them.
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
 * its share of the free money until it is full. The simulator may ask for any
 * month in any order.
 */
export function extraWithCushion(
  poolIn: (month: number) => number,
  cushionShortCents: number,
  sharePercent: number,
): (month: number) => number {
  // What the cushion takes, month by month (index 0 is month 1), worked out as far as asked.
  const taken: number[] = []
  let shortCents = cushionShortCents
  return (month) => {
    while (taken.length < month) {
      const most = Math.floor((poolIn(taken.length + 1) * sharePercent) / 100)
      taken.push(Math.min(shortCents, most))
      shortCents -= taken.at(-1)!
    }
    return poolIn(month) - taken[month - 1]!
  }
}

/** One plan's months ahead, from what is owed once today's payment is in. */
function outlookRun(facts: OutlookFacts, cardPlan: CardPlan): PayoffRun {
  const { toCardsCents, toCushionCents } = facts.sent[cardPlan]
  const debts = payoffDebts(debtsAfter(facts.debts, toCardsCents, facts.payoffOrder))
  if (cardPlan === 'minimums') return planPayoff(debts, 0, 'minimums')
  const minimums = startingMinimums(debts)
  const freeIn = freeByMonth(facts.free)
  const poolIn = (month: number) => Math.max(0, freeIn(month) - minimums)
  const shortCents = cardPlan === 'split' ? facts.cushionShortCents - toCushionCents : 0
  return planPayoff(
    debts,
    extraWithCushion(poolIn, shortCents, facts.cushionSharePercent),
    strategyFor(facts.payoffOrder),
  )
}

/** What is owed now on the debts worth paying down early, before anything is paid today. */
export const owedNow = (debts: SplitDebt[], payoffOrder: PayoffOrder): Debt[] =>
  payoffDebts(debtsAfter(debts, 0, payoffOrder))

/** Each debt's end, first to last: the ones today's payment clears, with no months ahead to plan, then the run's. */
export function outcomesOf(owed: Debt[], run: PayoffRun): DebtOutcome[] {
  const cleared = owed.filter(({ id }) => !run.debts.some((debt) => debt.id === id))
  return [
    ...cleared.map(({ id, name }) => ({ id, name, months: 0, interestCents: 0 })),
    ...run.debts,
  ]
}

/** The three card plans' outlooks, minimums first. */
export function cardOutlooks(facts: OutlookFacts): CardOutlook[] {
  const runs = CARD_PLANS.map((cardPlan) => ({ cardPlan, run: outlookRun(facts, cardPlan) }))
  const monthsOf = (cardPlan: CardPlan) => runs.find((one) => one.cardPlan === cardPlan)!.run.months
  const minimumsInterest = runs.find((one) => one.cardPlan === 'minimums')!.run.totalInterestCents
  const owed = owedNow(facts.debts, facts.payoffOrder)
  const owedCents = owed.reduce((sum, debt) => sum + debt.balanceCents, 0)
  const dateIn = (months: number | null) => payoffMonth(facts.today, months)
  const shown = chartMonths([monthsOf('statement'), monthsOf('split')])
  return runs.map(({ cardPlan, run }) => ({
    cardPlan,
    months: run.months,
    debtFreeDate: dateIn(run.months),
    totalInterestCents: run.totalInterestCents,
    interestSavedCents: Math.max(0, minimumsInterest - run.totalInterestCents),
    // Once today clears every card, there is nothing left to pay next month.
    firstMonthCents: run.debts.length > 0 ? run.monthlyPaymentCents : 0,
    debts: outcomesOf(owed, run).map((debt) => ({
      ...debt,
      paidOffDate: dateIn(debt.months),
    })),
    owedByMonth: [owedCents, ...run.owedByMonth.slice(1, shown + 1)],
  }))
}
