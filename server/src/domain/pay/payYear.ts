// The year ahead, month by month, by how many paychecks land in each. Pay
// every week or every two weeks comes 52 or 26 times a year, so a few months
// bring one paycheck more than the rest. Bills come monthly, so those months
// have a whole paycheck more than usual to give a job. Pay twice a month or
// monthly lands the same number of times every month, so it has no such
// months. Pure.
//
// The paydays come from the one payday rule (payday.ts paydaysAhead), never
// stepped on here: a next payday a holiday moved early (Christmas on a
// Friday paid Thursday Dec 24) would otherwise carry every payday after it
// a day early and put the third paycheck in the wrong month.

import { addDays, addMonths, dateParts, makeDate, type IsoDate } from '../../lib/dates.js'
import type { Cadence } from '../../lib/periods.js'

/** One month of the year ahead. */
export interface PayMonth {
  /** The month's first day. */
  month: IsoDate
  /** The paydays that land in it, in order. */
  paydays: IsoDate[]
}

export interface PayYear {
  /** The next twelve whole months, starting next month. */
  months: PayMonth[]
  /** How many paychecks most months bring: 2 every two weeks, 4 every week. */
  usual: number
  /** One paycheck, what a month with an extra one brings beyond the usual. */
  paycheckCents: number
}

/** The months that bring more paychecks than most, in order. */
export const fullerMonths = ({ months, usual }: PayYear): PayMonth[] =>
  months.filter((month) => month.paydays.length > usual)

/** How many paychecks most months bring, for the cadences whose count varies. */
const USUAL: Partial<Record<Cadence, number>> = { week: 4, biweek: 2 }

/** The pay a year is projected from: how often it comes and its usual paycheck. */
export interface PayYearFrom {
  cadence: Cadence
  paycheckCents: number
}

/** Every payday after today up to and including `last`, by the one payday rule (payday.ts). */
export type PaydaysThrough = (last: IsoDate) => IsoDate[]

/** The year ahead for this pay, or null when every month brings the same number of paychecks. */
export function payYearOf(
  pay: PayYearFrom,
  today: IsoDate,
  paydaysThrough: PaydaysThrough,
): PayYear | null {
  const usual = USUAL[pay.cadence]
  if (usual === undefined) return null
  const { year, month } = dateParts(today)
  // Whole months only: the one under way would count only the paydays still to come.
  const first = makeDate(year, month + 1, 1)
  const until = addMonths(first, 12)
  const paydays = paydaysThrough(addDays(until, -1)).filter((day) => day >= first)
  const months = Array.from({ length: 12 }, (_, index) => {
    const start = addMonths(first, index)
    const end = addMonths(first, index + 1)
    return { month: start, paydays: paydays.filter((day) => day >= start && day < end) }
  })
  return { months, usual, paycheckCents: pay.paycheckCents }
}
