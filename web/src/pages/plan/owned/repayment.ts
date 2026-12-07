// A loan's repayment plan, worked both ways: the monthly payment that clears
// it by a chosen month, or the month a chosen payment clears it. Payments
// start next month and come once a month. Counting goes through the same
// month by month plan as the Debts page (planPayoff, which rounds interest to
// the cent each month), so the form and Debts always name the same month.
// Pure math; nothing is paid.

import { addMonths, dateParts, makeDate, type IsoDate } from '../../../../../server/src/lib/dates'
import { MAX_MONTHS, planPayoff } from '../../../../../server/src/domain/payoff'

export { MAX_MONTHS }

/** A rate in percent as the server keeps it, in basis points: 6.5% is 650. No rate is 0. */
const basisPoints = (aprPercent: number | null) => Math.round((aprPercent ?? 0) * 100)

/** The interest the first month adds, rounded to the cent as the server does. */
export function firstInterest(balanceCents: number, aprPercent: number | null): number {
  return Math.round((balanceCents * basisPoints(aprPercent)) / 10_000 / 12)
}

/**
 * How many monthly payments there are from next month to `endMonth` (the
 * first of that month, like 2027-06-01), counting both. Zero or less when
 * that month is this one or already past.
 */
export function paymentsUntil(today: IsoDate, endMonth: IsoDate): number {
  const now = dateParts(today)
  const end = dateParts(endMonth)
  return (end.year - now.year) * 12 + (end.month - now.month)
}

/** The month the last of `payments` monthly payments falls in, as its first day. */
export function lastPaymentMonth(today: IsoDate, payments: number): IsoDate {
  const { year, month } = dateParts(today)
  return addMonths(makeDate(year, month, 1), payments)
}

/**
 * How many payments of `paymentCents` clear `balanceCents`, as the Debts page
 * plans it, or null when they never do within 50 years: a payment that does
 * not even cover the interest never does.
 */
export function paymentsToClear(
  balanceCents: number,
  aprPercent: number | null,
  paymentCents: number,
): number | null {
  const loan = {
    id: 'loan',
    name: 'loan',
    type: 'loan' as const,
    balanceCents,
    aprBps: basisPoints(aprPercent),
    minimumCents: paymentCents,
  }
  return planPayoff([loan], 0, 'minimums').months
}

/** A payment worked out from an end month, and how many of it the plan really takes. */
export interface Repayment {
  paymentCents: number
  payments: number
}

/**
 * The monthly payment, in whole cents, that clears `balanceCents` within
 * `payments` payments, with the count it takes (a rounded payment can finish
 * a month early). It is the usual loan payment rounded up to the cent; where
 * the server's monthly rounding would leave a few cents over, it is raised a
 * cent at a time until the plan clears in time.
 */
export function paymentToClear(
  balanceCents: number,
  aprPercent: number | null,
  payments: number,
): Repayment {
  const rate = basisPoints(aprPercent) / 10_000 / 12
  let payment =
    rate === 0
      ? Math.ceil(balanceCents / payments)
      : Math.ceil((balanceCents * rate) / (1 - (1 + rate) ** -payments))
  // Always ends: a payment of the whole balance and its interest clears in one.
  for (;;) {
    const count = paymentsToClear(balanceCents, aprPercent, payment)
    if (count !== null && count <= payments) return { paymentCents: payment, payments: count }
    payment += 1
  }
}
