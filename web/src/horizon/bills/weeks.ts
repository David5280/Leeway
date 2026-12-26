// The weeks ahead as the Bills picture draws them: everything due on its day,
// and each paycheck beside what it has to pay. Works from get_forecast alone,
// cut at each payday by the one rule every screen uses (lib/paydayWindows.ts).
// Pure.

import type { Forecast, ForecastItem } from '../../api/client'
import { addDays, daysBetween, type IsoDate } from '../../lib/dates'
import { countsOn, paydayWindows } from '../../lib/paydayWindows'

/** Where the money for it comes from: checking, a card paid later, or money to put aside. */
export type DueKind = 'bill' | 'payment' | 'on_card' | 'event'

/** One thing due, or one event likely to cost money. */
export interface Due {
  key: string
  kind: DueKind
  name: string
  /** Days from today; something overdue is still to pay, so it counts today. */
  day: number
  date: IsoDate
  /** Null for an event with nothing to go by yet. */
  cents: number | null
  /** The bill, or the card or loan a payment is for; null for an event. */
  billId: string | null
  accountId?: string
  /** The card a bill rides on; null for everything else. */
  cardName: string | null
  overdue: boolean
  /** The event itself, for where it leads and what its amount goes by. */
  event: Extract<ForecastItem, { type: 'event' }> | null
}

/** What one paycheck has to pay, up to the next one. */
export interface Paycheck {
  /** The payday it lands on; null for the days before the first, paid from checking now. */
  payday: IsoDate | null
  /** What usually lands; null before the first payday, or while that is not known. */
  payCents: number | null
  /** Days from today to its first day, and to the day after its last one shown. */
  startDay: number
  endDay: number
  /** False when the weeks shown end before the next payday, so more may be due. */
  whole: boolean
  due: Due[]
  /** What leaves checking in it: bills and card payments. */
  leavesCents: number
  /** What is charged to cards in it, and paid when they are. */
  onCardsCents: number
  /** The part of the paycheck that leaves for bills, 0 to 1 or more; null while pay is not known. */
  share: number | null
}

export interface Weeks {
  today: IsoDate
  /** Days shown, today the first. */
  days: number
  paychecks: Paycheck[]
}

/** Whether it takes money out of checking on its day. */
export const leavesChecking = ({ kind }: Due): boolean => kind === 'bill' || kind === 'payment'

/** Everything due in the weeks ahead, soonest first, then the largest. */
export function dueIn({ today, weeks, onCards }: Forecast): Due[] {
  const on = (date: IsoDate) => {
    const counts = countsOn(date, today)
    return { date: counts, day: daysBetween(today, counts) }
  }
  const listed = weeks.flatMap((week) =>
    week.items.flatMap((item): Omit<Due, 'key'>[] => {
      if (item.type === 'payday') return []
      const shared = { ...on(item.date), cardName: null }
      if (item.type === 'event') {
        const { title: name, suggestedCents: cents } = item
        return [
          { ...shared, kind: 'event', name, cents, billId: null, overdue: false, event: item },
        ]
      }
      const { name, amountCents: cents, billId, accountId, overdue = false } = item
      const kind = accountId ? 'payment' : 'bill'
      return [{ ...shared, kind, name, cents, billId, accountId, overdue, event: null }]
    }),
  )
  const riding = onCards.map(
    ({ date, name, amountCents: cents, billId, cardName }): Omit<Due, 'key'> => ({
      ...on(date),
      kind: 'on_card',
      name,
      cents,
      billId,
      cardName,
      overdue: false,
      event: null,
    }),
  )
  return [...listed, ...riding]
    .map((due, index) => ({ ...due, key: `${due.date}-${due.name}-${index}` }))
    .sort((a, b) => a.day - b.day || (b.cents ?? 0) - (a.cents ?? 0))
}

const sumOf = (due: Due[]) => due.reduce((sum, one) => sum + (one.cents ?? 0), 0)

/** The weeks ahead, each paycheck with what it pays; one stretch of days with no payday in sight. */
export function weeksOf(forecast: Forecast): Weeks {
  const { today, weeks } = forecast
  const all = dueIn(forecast)
  const last = weeks.at(-1)?.end ?? today
  const cut = paydayWindows(forecast)
  const windows = cut.length > 0 ? cut : [{ payday: null, start: today, end: last, whole: false }]
  const paychecks = windows.map(({ payday, start, end, whole }): Paycheck => {
    const due = all.filter((one) => one.date >= start && one.date <= end)
    const leavesCents = sumOf(due.filter(leavesChecking))
    const payCents = payday?.amountCents ?? null
    return {
      payday: payday?.date ?? null,
      payCents,
      startDay: daysBetween(today, start),
      endDay: daysBetween(today, addDays(end, 1)),
      whole,
      due,
      leavesCents,
      onCardsCents: sumOf(due.filter((one) => one.kind === 'on_card')),
      share: payCents ? leavesCents / payCents : null,
    }
  })
  return { today, days: daysBetween(today, last) + 1, paychecks }
}

/** The paycheck that gives up the largest part of itself, of those seen whole; null when none is known to pay anything. */
export function heaviest({
  paychecks,
}: Weeks): (Paycheck & { share: number; payday: IsoDate }) | null {
  const known = paychecks.flatMap((one) =>
    one.payday && one.share && one.whole ? [{ ...one, payday: one.payday, share: one.share }] : [],
  )
  return known.sort((a, b) => b.share - a.share)[0] ?? null
}

/** How things stand on a day in the weeks ahead. */
export interface BillsDay {
  date: IsoDate
  due: Due[]
  /** What leaves checking that day, and from today through it. */
  dayCents: number
  soFarCents: number
  /** The next day after it with something leaving checking; null with none in sight. */
  next: Due | null
}

export function standingOn({ today, paychecks }: Weeks, day: number): BillsDay {
  const all = paychecks.flatMap((one) => one.due)
  const leaving = all.filter(leavesChecking)
  const due = all.filter((one) => one.day === day)
  return {
    date: addDays(today, day),
    due,
    dayCents: sumOf(due.filter(leavesChecking)),
    soFarCents: sumOf(leaving.filter((one) => one.day <= day)),
    next: leaving.find((one) => one.day > day) ?? null,
  }
}
