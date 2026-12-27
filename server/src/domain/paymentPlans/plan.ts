// A purchase a card lets the owner pay off in equal monthly parts at 0%, like
// a store's 12 month offer. A bank counts all of it in the card's balance and
// statement, but asks for one part a month, inside the card's minimum. Paying
// the rest early saves nothing, and paying everything else on the statement
// is enough to keep the card free of interest. Pure, and shared with the web
// app: every figure that leaves a plan out of a balance or a statement gets
// it from here.

import { addMonths, type IsoDate } from '../../lib/dates.js'

export interface PaymentPlan {
  id: string
  accountId: string
  name: string
  /** What was bought on it, in all. */
  amountCents: number
  months: number
  /** The day it was bought: the next statement asks for the first payment. */
  startedOn: IsoDate
}

type Terms = Pick<PaymentPlan, 'amountCents' | 'months' | 'startedOn'>

/** What a card carries at 0%, read with the statement that says how far along each plan is. */
export interface PlannedCard {
  paymentPlans: PaymentPlan[]
  bankDetails: { lastStatementDate: IsoDate | null } | null
}

/** One month's payment, rounded up, so the last month has whatever is left. */
export const monthlyPayment = ({ amountCents, months }: Omit<Terms, 'startedOn'>): number =>
  Math.ceil(amountCents / months)

/** One payment on it, 1 the first: the last is for whatever is left. */
export const planPayment = (plan: Omit<Terms, 'startedOn'>, which: number): number =>
  Math.max(0, Math.min(monthlyPayment(plan), plan.amountCents - monthlyPayment(plan) * (which - 1)))

/** How many payments statements have asked for by this one: none before the purchase. */
export function paymentsAsked({ months, startedOn }: Terms, statementDate: IsoDate): number {
  let asked = 0
  while (asked < months && addMonths(startedOn, asked) <= statementDate) asked++
  return asked
}

/** Where a plan stands as of a card's latest statement. */
export interface PlanNow {
  /** Payments no statement has asked for yet, and what they come to. */
  paymentsLeft: number
  laterCents: number
  /** Whether the purchase is on the latest statement. */
  billed: boolean
}

export function planNow(plan: Terms, statementDate: IsoDate): PlanNow {
  const asked = paymentsAsked(plan, statementDate)
  return {
    paymentsLeft: plan.months - asked,
    laterCents: Math.max(0, plan.amountCents - monthlyPayment(plan) * asked),
    billed: asked > 0,
  }
}

/** A card's plans with payments still to be asked for; none without a statement to go by. */
export function plansLeft({ paymentPlans, bankDetails }: PlannedCard): (PaymentPlan & PlanNow)[] {
  const statementDate = bankDetails?.lastStatementDate
  if (!statementDate) return []
  return paymentPlans
    .map((plan) => ({ ...plan, ...planNow(plan, statementDate) }))
    .filter((plan) => plan.laterCents > 0)
}

/** The part of a card's balance at 0% that nothing asks for yet. */
export const laterOnPlans = (card: PlannedCard): number =>
  plansLeft(card).reduce((sum, plan) => sum + plan.laterCents, 0)

/** The same part of its latest statement: a purchase made since is not on it. */
export const laterOnStatement = (card: PlannedCard): number =>
  plansLeft(card).reduce((sum, plan) => sum + (plan.billed ? plan.laterCents : 0), 0)

/** What its latest statement asks for toward its plans, inside the card's minimum. */
export function askedForPlans({ paymentPlans, bankDetails }: PlannedCard): number {
  const statementDate = bankDetails?.lastStatementDate
  if (!statementDate) return 0
  return paymentPlans
    .map((plan) => {
      const asked = paymentsAsked(plan, statementDate)
      // Asked for by an earlier statement, so this one asks for no more.
      if (asked === paymentsAsked(plan, addMonths(statementDate, -1))) return 0
      return planPayment(plan, asked)
    })
    .reduce((sum, cents) => sum + cents, 0)
}

/** What a card owes that its rate applies to, or will once left unpaid: all but the plans. */
export const balanceBesidePlans = (card: PlannedCard & { balanceCents: number | null }): number =>
  Math.max(0, (card.balanceCents ?? 0) - laterOnPlans(card))
