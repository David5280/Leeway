// The year ahead, month by month, by how many paychecks land in each. Pay
// every week or every two weeks comes 52 or 26 times a year, so a few months
// bring one paycheck more than the rest. Bills come monthly, so those months
// have a whole paycheck more than usual to give a job. Pay twice a month or
// monthly lands the same number of times every month, so it has no such
// months. Pure.

import { addMonths, dateParts, makeDate, type IsoDate } from '../../lib/dates.js'
import type { Cadence } from '../../lib/periods.js'
import { nextPaydayAfter } from './cadence.js'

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

/** How many paychecks most months bring, for the cadences whose count varies. */
const USUAL: Partial<Record<Cadence, number>> = { week: 4, biweek: 2 }

/** The pay a year is projected from: its cadence, next payday and usual paycheck. */
export interface PayYearFrom {
  cadence: Cadence
  nextPayday: IsoDate
  paycheckCents: number
}

/** Every payday from `from` up to but not including `until`, stepped on from the next one. */
function paydaysBetween(pay: PayYearFrom, from: IsoDate, until: IsoDate): IsoDate[] {
  const dates: IsoDate[] = []
  let payday = pay.nextPayday
  while (payday < until) {
    if (payday >= from) dates.push(payday)
    payday = nextPaydayAfter([pay.nextPayday], pay.cadence, payday)
  }
  return dates
}

/** The year ahead for this pay, or null when every month brings the same number of paychecks. */
export function payYearOf(pay: PayYearFrom, today: IsoDate): PayYear | null {
  const usual = USUAL[pay.cadence]
  if (usual === undefined) return null
  const { year, month } = dateParts(today)
  // Whole months only: the one under way would count only the paydays still to come.
  const first = makeDate(year, month + 1, 1)
  const until = addMonths(first, 12)
  const paydays = paydaysBetween(pay, first, until)
  const months = Array.from({ length: 12 }, (_, index) => {
    const start = addMonths(first, index)
    const end = addMonths(first, index + 1)
    return { month: start, paydays: paydays.filter((day) => day >= start && day < end) }
  })
  return { months, usual, paycheckCents: pay.paycheckCents }
}
