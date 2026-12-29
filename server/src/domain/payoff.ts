// Debt payoff plans: month by month, how long each debt takes to clear and
// what it costs in interest, under the avalanche or snowball strategy.
// Pure math, no I/O. It plans payments; it never makes them.

import { addMonths, type IsoDate } from '../lib/dates.js'
import { interestOnBalance } from './cardInterest.js'
import type { PayoffOrder } from './savings/planSettings.js'

export interface Debt {
  id: string
  name: string
  /**
   * A credit card's minimum moves with its balance each month; a loan's
   * payment stays the same.
   */
  type: 'credit' | 'loan'
  /** What is owed now, positive. */
  balanceCents: number
  /** Yearly interest rate in basis points: 2499 is 24.99%. */
  aprBps: number
  /**
   * The required payment: a loan's every month, a card's for this month
   * only. Later card minimums, and a card's whose minimum is unknown, follow
   * the usual card formula (1% of the balance plus interest, at least $25),
   * as a bank works them out from each statement.
   */
  minimumCents: number | null
}

/** Avalanche pays the highest rate first (least interest); snowball the smallest balance (quick wins). */
export type Strategy = 'avalanche' | 'snowball' | 'minimums'

/** The strategy that follows the owner's setting for where extra goes first. */
export const strategyFor = (order: PayoffOrder): 'avalanche' | 'snowball' =>
  order === 'rate' ? 'avalanche' : 'snowball'

export interface DebtOutcome {
  id: string
  name: string
  /** Months from now until it is paid off, or null if it never is within the plan's limit. */
  months: number | null
  interestCents: number
}

export interface PayoffPlan {
  strategy: Strategy
  /** Paid each month in total: every minimum plus the extra. */
  monthlyPaymentCents: number
  /** Months until every debt is paid, or null if that never happens within the limit. */
  months: number | null
  totalInterestCents: number
  /** In the order they get paid off. */
  debts: DebtOutcome[]
}

/** A plan with the path it takes, month by month, for the screens that draw it. */
export interface PayoffRun extends PayoffPlan {
  /**
   * What is owed in all at the start (index 0) and after each month, until
   * every debt is paid (the last entry is 0) or the plan's limit.
   */
  owedByMonth: number[]
  /** The same for each debt, by its id. */
  owedOnEach: ReadonlyMap<string, number[]>
}

/**
 * How many months of pay and interest the first month ahead holds: the next
 * calendar month, and as much of a month as the paychecks still to come in
 * this one bring (pay/firstMonth.ts). So a plan of so many months ends in the
 * same month whichever day it is read on, and the first of the month does not
 * move it. 1 is a month like every other.
 */
export type FirstMonth = number

/** One round of interest and then payments. */
export interface PayStep {
  /** How many months of interest and minimums it is. */
  months: number
  /** The part it is of all the money the month has. */
  share: number
}

/** A month's steps: one, but for a first month that holds more, which begins with what is left of this one. */
export const stepsIn = (month: number, first: FirstMonth): PayStep[] =>
  month > 1 || first === 1
    ? [{ months: 1, share: 1 }]
    : [
        { months: first - 1, share: (first - 1) / first },
        { months: 1, share: 1 / first },
      ]

/** The plan stops here (50 years): a payment that barely beats interest never finishes. */
export const MAX_MONTHS = 600

const CARD_MINIMUM_FLOOR_CENTS = 2500

/**
 * The minimum due in `month` (1 is this one), for a balance that already
 * includes that month's interest. A card's stated minimum is only this
 * month's: held fixed, one below the interest would never pay the card off.
 */
function minimumDue(debt: Debt, balanceCents: number, interestCents: number, month: number) {
  const stated = debt.type === 'loan' || month === 1 ? debt.minimumCents : null
  const minimum =
    stated ?? Math.max(CARD_MINIMUM_FLOOR_CENTS, Math.round(balanceCents * 0.01) + interestCents)
  return Math.min(minimum, balanceCents)
}

/** Debts in the order extra money goes to them; ties keep the original order. */
export function targetOrder(debts: Debt[], strategy: Strategy): Debt[] {
  if (strategy === 'avalanche') return [...debts].sort((a, b) => b.aprBps - a.aprBps)
  if (strategy === 'snowball') return [...debts].sort((a, b) => a.balanceCents - b.balanceCents)
  return debts
}

/**
 * A debt as every payoff plan takes it, so the Debts page, Home and the money
 * plan give the same dates: what was carried from the latest statement (newer
 * charges are this month's spending, paid from the budget), with a card's
 * minimum by the usual formula as it falls with the balance.
 */
export function carriedDebt(
  debt: Pick<Debt, 'id' | 'name' | 'type' | 'aprBps' | 'minimumCents'>,
  carriedCents: number,
): Debt {
  const { id, name, type, aprBps } = debt
  const minimumCents = type === 'loan' ? debt.minimumCents : null
  return { id, name, type, aprBps, balanceCents: carriedCents, minimumCents }
}

/** The first month's minimums: what someone already has to pay. */
export function startingMinimums(debts: Debt[]): number {
  return debts.reduce((sum, debt) => {
    const interest = interestOnBalance(debt.balanceCents, debt.aprBps)
    return sum + minimumDue(debt, debt.balanceCents + interest, interest, 1)
  }, 0)
}

/** The extra paid each month beyond the minimums: the same every month, or in all by month (1 is the first). */
export type Extra = number | ((month: number) => number)

/**
 * Simulates paying the debts. Each month interest is added, every debt gets
 * its minimum, and the rest of the monthly payment goes to the target debt
 * per the strategy, then the next. The monthly payment stays the same as
 * debts clear, so a paid-off debt's minimum rolls onto the next target; card
 * minimums that grow past it are still paid in full.
 * An extra given by month changes that payment month to month, as when a
 * cushion takes part of the money until it fills. With strategy "minimums"
 * there is no extra and nothing rolls over.
 */
export function planPayoff(
  debts: Debt[],
  extraCents: Extra,
  strategy: Strategy,
  first: FirstMonth = 1,
): PayoffRun {
  const order = targetOrder(debts, strategy)
  const balances = new Map(debts.map((d) => [d.id, d.balanceCents]))
  const interest = new Map(debts.map((d) => [d.id, 0]))
  const paidOffAt = new Map<string, number>()
  const owedOnEach = new Map(debts.map((d) => [d.id, [d.balanceCents]]))
  const owedNow = () => [...balances.values()].reduce((sum, owed) => sum + Math.max(0, owed), 0)
  const owedByMonth = [owedNow()]
  const minimums = startingMinimums(debts)
  const holds = (month: number) => (month === 1 ? first : 1)
  const extraIn =
    typeof extraCents === 'number'
      ? (month: number) => Math.round(extraCents * holds(month))
      : extraCents
  const budgetIn = (month: number) =>
    strategy === 'minimums' ? 0 : Math.round(minimums * holds(month)) + Math.max(0, extraIn(month))

  const payStep = ({ months, share }: PayStep, month: number) => {
    let spent = 0
    for (const debt of order) {
      const owed = balances.get(debt.id)!
      if (owed <= 0) continue
      const monthsInterest = interestOnBalance(owed, debt.aprBps)
      const charge = Math.round(monthsInterest * months)
      interest.set(debt.id, interest.get(debt.id)! + charge)
      const due = minimumDue(debt, owed + charge, monthsInterest, month)
      const payment = Math.min(owed + charge, Math.round(due * months))
      balances.set(debt.id, owed + charge - payment)
      spent += payment
    }
    // Whatever is left of the money goes to targets in order.
    let extra = Math.max(0, Math.round(budgetIn(month) * share) - spent)
    for (const debt of order) {
      if (extra === 0) break
      const payment = Math.min(extra, balances.get(debt.id)!)
      balances.set(debt.id, balances.get(debt.id)! - payment)
      extra -= payment
    }
  }

  for (let month = 1; month <= MAX_MONTHS && paidOffAt.size < debts.length; month++) {
    for (const step of stepsIn(month, first)) payStep(step, month)
    for (const { id } of order) {
      const owed = balances.get(id)!
      owedOnEach.get(id)!.push(owed)
      if (owed <= 0 && !paidOffAt.has(id)) paidOffAt.set(id, month)
    }
    owedByMonth.push(owedNow())
  }

  const outcomes = order
    .map((debt) => ({
      id: debt.id,
      name: debt.name,
      months: paidOffAt.get(debt.id) ?? null,
      interestCents: interest.get(debt.id)!,
    }))
    .sort((a, b) => (a.months ?? Infinity) - (b.months ?? Infinity))
  const finished = paidOffAt.size === debts.length
  return {
    strategy,
    monthlyPaymentCents: strategy === 'minimums' ? minimums : Math.round(budgetIn(1) / first),
    months: finished ? Math.max(0, ...paidOffAt.values()) : null,
    totalInterestCents: outcomes.reduce((sum, o) => sum + o.interestCents, 0),
    debts: outcomes,
    owedByMonth,
    owedOnEach,
  }
}

/**
 * The month a plan of `months` months, started today, finishes in, as its
 * first day: every screen shows the month and year, and the plan knows no
 * finer than that. Null when it never finishes. The one date for a payoff,
 * so the debt plans and the money plan's outlook always agree.
 */
export function payoffMonth(today: IsoDate, months: number | null): IsoDate | null {
  return months === null ? null : `${addMonths(today, months).slice(0, 7)}-01`
}
