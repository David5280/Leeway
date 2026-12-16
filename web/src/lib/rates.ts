// The savings rate month by month, as the savings rate chart reads it: what a
// finished month usually saves, and the level each month is drawn against.
// Pure. The server counts each month (bank transfers to savings, plus the
// pension and the 401(k), 457 or 403(b) Leeway knows from when each began)
// and leaves off a month the bank history starts partway through. A month with
// no rate is unknown, never zero, since a payroll deduction Leeway does not
// know never reaches the bank. The usual month's rate (usual) is the
// server's: what is saved a month out of pay a month, the same figure the
// profile and the check-in give.

import type { Output } from '../api/client'

export type SavingsRates = Output<'get_savings_rates'>
export type MonthRate = SavingsRates['months'][number]

/** The months from the first with pay or saving seen, leaving off those before the bank history. */
export function fromFirstMonth(months: MonthRate[]): MonthRate[] {
  const first = months.findIndex(
    (month) => month.current || month.payCents > 0 || month.savedCents > 0,
  )
  return months.slice(Math.max(0, first))
}

/**
 * The dashed level the bars read against: the owner's own target when they
 * set one, otherwise the usual month, so nothing reads as short of a target
 * they never chose.
 */
export function rateLevel(rates: SavingsRates): { percent: number; label: string } | null {
  if (rates.targetPercent !== null) return { percent: rates.targetPercent, label: 'Your target' }
  const usual = rates.usual?.percent ?? null
  return usual === null ? null : { percent: usual, label: 'Usual' }
}

/** Whether a month reached the owner's own target; false without one. */
export function reachedTarget(month: MonthRate, targetPercent: number | null): boolean {
  return targetPercent !== null && month.percent !== null && month.percent >= targetPercent
}

/**
 * Why a month has no rate, in a few words. A month with pay and no rate had
 * nothing saved that Leeway can see, since anything saved gives it a rate.
 */
export function whyNotKnown(month: MonthRate, money: (cents: number) => string): string {
  return month.payCents > 0 ? `${money(month.payCents)} of pay, no saving seen` : 'No pay seen'
}

/** What stands in for the usual rate before there is one: what is missing so far. */
export function notKnownYet(months: MonthRate[]): string {
  const paid = months.some((month) => !month.current && month.payCents > 0)
  return paid ? 'Pay shows, but no saving does yet' : 'A rate shows once a month of pay ends'
}

/** The newest finished month that had pay, or null before one ends. */
export function lastPaidMonth(months: MonthRate[]): MonthRate | null {
  return months.findLast((month) => !month.current && month.payCents > 0) ?? null
}
