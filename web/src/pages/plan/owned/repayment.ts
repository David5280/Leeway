// A loan's repayment plan, worked both ways: the monthly payment that clears
// it by a chosen month, or the month a chosen payment clears it. Payments
// start next month and come once a month, with the rate (if any) added
// monthly, so a loan from family with no rate is simply what is owed split
// evenly. Pure math; nothing is paid.

import { addMonths, dateParts, makeDate, type IsoDate } from '../../../../../server/src/lib/dates'

/** The longest plan worked out, 50 years, past which a loan reads as never cleared. */
export const MAX_MONTHS = 600

/** The monthly rate as a fraction: 6% a year is 0.005. Zero for no rate. */
const monthlyRate = (aprPercent: number | null) => (aprPercent ?? 0) / 1200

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
 * The monthly payment, in whole cents rounded up, that clears `balanceCents`
 * in `payments` payments. With a rate this is the usual loan payment, so
 * every payment is the same and the last one clears what is left.
 */
export function paymentToClear(
  balanceCents: number,
  aprPercent: number | null,
  payments: number,
): number {
  const rate = monthlyRate(aprPercent)
  if (rate === 0) return Math.ceil(balanceCents / payments)
  return Math.ceil((balanceCents * rate) / (1 - (1 + rate) ** -payments))
}

/**
 * How many payments of `paymentCents` clear `balanceCents`, or null when they
 * never do: the payment does not even cover the interest, or it would take
 * longer than 50 years.
 */
export function paymentsToClear(
  balanceCents: number,
  aprPercent: number | null,
  paymentCents: number,
): number | null {
  const rate = monthlyRate(aprPercent)
  const interest = balanceCents * rate
  if (paymentCents <= interest) return null
  const payments =
    rate === 0
      ? Math.ceil(balanceCents / paymentCents)
      : Math.ceil(-Math.log(1 - interest / paymentCents) / Math.log(1 + rate))
  return payments > MAX_MONTHS ? null : payments
}
