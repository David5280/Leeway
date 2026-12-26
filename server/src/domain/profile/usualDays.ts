// The days a typical month's spending is measured over: from the current
// job's first paycheck, so an old job or the gap after it does not shape it,
// kept between eight weeks and about three months. Weeks of holiday shopping
// are never among them: each one skipped is a day further back instead
// (usualSpending.ts), so a December of gifts reads as no one's usual month,
// even for a job that started just before it. Pure.

import { addDays, daysBetween, maxDate, type IsoDate } from '../../lib/dates.js'
import type { DateRange } from '../categoryTotals.js'
import { daysIn, latestUsualDays, outsideSeasons } from '../usualSpending.js'

/** The most days measured: about three months. */
export const SPENDING_MAX_DAYS = 91

/**
 * The fewest: eight weeks, even when the job started a week ago, so a month
 * or two of spending is always behind the figure.
 */
export const SPENDING_MIN_DAYS = 56

/** Less bank history than this is too little to call any month typical. */
export const SPENDING_LEAST_DAYS = 28

export interface UsualDays {
  /** The first day measured. */
  start: IsoDate
  /** How many days are measured in all. */
  days: number
  /** The days themselves, oldest first, up to yesterday. */
  ranges: DateRange[]
}

const usualDays = (ranges: DateRange[]): UsualDays => ({
  start: ranges[0]!.start,
  days: daysIn(ranges),
  ranges,
})

/** How many days to measure: those since the job started, within the limits; the most with no job. */
function daysWanted(today: IsoDate, employerSince: IsoDate | null): number {
  if (employerSince === null) return SPENDING_MAX_DAYS
  const onTheJob = daysIn(outsideSeasons({ start: employerSince, end: today }))
  return Math.min(SPENDING_MAX_DAYS, Math.max(SPENDING_MIN_DAYS, onTheJob))
}

/**
 * The days to measure as of today, from the first the bank history holds.
 * A history too short to have SPENDING_LEAST_DAYS outside the holidays goes
 * by every day it has; null when even that is too few.
 */
export function usualDaysOf(
  today: IsoDate,
  employerSince: IsoDate | null,
  firstDataDay: IsoDate | null,
): UsualDays | null {
  if (firstDataDay === null) return null
  const wanted = daysWanted(today, employerSince)
  const usual = latestUsualDays(today, wanted, firstDataDay)
  if (daysIn(usual) >= SPENDING_LEAST_DAYS) return usualDays(usual)
  const start = maxDate(addDays(today, -wanted), firstDataDay)
  if (daysBetween(start, today) < SPENDING_LEAST_DAYS) return null
  return usualDays([{ start, end: today }])
}
