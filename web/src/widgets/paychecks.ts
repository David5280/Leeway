// The six weeks ahead, paycheck by paycheck: the days before the next payday,
// then each paycheck up to the one after it, with the bills due and the money
// to set aside in that stretch, and what is left. A paycheck whose stretch
// runs past the six weeks is left out, since bills after the window are not
// known and its leftover would read too high. Pure, from get_forecast.

import type { Forecast, ForecastItem } from '../api/client'
import { addDays } from '../lib/dates'
import type { MoneyText } from '../lib/money'

type Bill = Extract<ForecastItem, { type: 'bill' }>

/** One stretch of days and the money through it. */
export interface Stretch {
  /** The payday that opens it, or null for the days before the next payday. */
  payday: string | null
  /** Its last day: the day before the next payday. */
  end: string
  /** What the paycheck brings, or null before payday or while its amount is unknown. */
  payCents: number | null
  bills: Bill[]
  billsCents: number
  /** What the calendar's events ahead suggest setting aside. */
  setAsideCents: number
  /** Pay less bills and set-asides; null without a paycheck amount. */
  leftCents: number | null
}

/** One stretch from its items. */
function stretch(
  payday: string | null,
  end: string,
  payCents: number | null,
  items: ForecastItem[],
): Stretch {
  const bills = items.filter((item): item is Bill => item.type === 'bill')
  const billsCents = bills.reduce((sum, bill) => sum + bill.amountCents, 0)
  const setAsideCents = items.reduce(
    (sum, item) => sum + (item.type === 'event' ? (item.suggestedCents ?? 0) : 0),
    0,
  )
  const leftCents = payCents === null ? null : payCents - billsCents - setAsideCents
  return { payday, end, payCents, bills, billsCents, setAsideCents, leftCents }
}

/** The paydays in the six weeks, soonest first. */
const paydaysOf = (forecast: Forecast) =>
  forecast.weeks.flatMap((week) => week.items).filter((item) => item.type === 'payday')

/** The next payday in the six weeks, or null while pay is not set up. */
export const nextPayday = (forecast: Forecast): string | null =>
  paydaysOf(forecast)[0]?.date ?? null

/**
 * The forecast as stretches between paydays, soonest first. Nothing without
 * a payday ahead (pay not set up). The days before the first payday show
 * only when something falls in them; an overdue bill counts there.
 */
export function paycheckStretches(forecast: Forecast): Stretch[] {
  const items = forecast.weeks.flatMap((week) => week.items)
  const paydays = paydaysOf(forecast)
  const [first] = paydays
  if (!first) return []
  const within = (from: string | null, to: string) =>
    items.filter(
      (item) => item.type !== 'payday' && (from === null || item.date >= from) && item.date <= to,
    )
  const before = stretch(null, addDays(first.date, -1), null, within(null, addDays(first.date, -1)))
  // Each payday runs to the day before the next; the last one has no known end.
  const paychecks = paydays.slice(0, -1).map((payday, i) => {
    const end = addDays(paydays[i + 1]!.date, -1)
    return stretch(payday.date, end, payday.amountCents, within(payday.date, end))
  })
  const hasBefore = before.bills.length > 0 || before.setAsideCents > 0
  return hasBefore ? [before, ...paychecks] : paychecks
}

/** The paycheck with the least left over, or null when no paycheck amount is known. */
export function tightest(stretches: readonly Stretch[]): Stretch | null {
  const known = stretches.filter((one) => one.leftCents !== null)
  if (known.length === 0) return null
  return known.reduce((low, one) => (one.leftCents! < low.leftCents! ? one : low))
}

/** What a stretch has due: its bills and what to set aside. */
export const dueCents = (one: Stretch) => one.billsCents + one.setAsideCents

/** The scale every bar is drawn against: the biggest paycheck or amount due, at least a cent. */
export function barScale(stretches: readonly Stretch[]): number {
  return Math.max(1, ...stretches.map((one) => Math.max(one.payCents ?? 0, dueCents(one))))
}

/**
 * The line over the stretches: which paycheck is tightest and what it
 * leaves; with no paycheck amount known, what is due across them; and with
 * only one payday in the six weeks (monthly pay), when it comes.
 */
export function stretchesInsight(
  stretches: readonly Stretch[],
  payday: string,
  { money, exact }: MoneyText,
  day: (iso: string) => string,
): string {
  if (!stretches.some((one) => one.payday)) {
    return `Your next paycheck is ${day(payday)}. The one after it falls past six weeks, so what it leaves shows closer to then.`
  }
  const low = tightest(stretches)
  if (!low) {
    const due = stretches.reduce((sum, one) => sum + dueCents(one), 0)
    return `${exact(due)} is due across the paychecks ahead. Confirm your pay to see what each one leaves.`
  }
  const when = day(low.payday!)
  if (low.leftCents! < 0) {
    return `The ${when} paycheck falls ${money(-low.leftCents!)} short of what is due before the next.`
  }
  return `Your tightest paycheck is ${when}, with ${money(low.leftCents!)} left after what is due.`
}
