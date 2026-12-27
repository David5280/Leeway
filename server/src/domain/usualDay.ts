// The day a repeating charge usually comes, and so when the next is expected:
// on its usual day, not simply one step after the last. A payment made late once, or moved by a weekend or a
// holiday, would otherwise move every date after it. Pure.

import { daysBetween, type IsoDate } from '../lib/dates.js'
import { addCadence, type Cadence } from '../lib/periods.js'
import { lastBefore, nextOnOrAfter } from '../lib/schedule.js'

/** The latest days that show the usual one: a day that really moved wins after three. */
const LATEST = 5
/** Fewer days than this cannot tell a usual day from an odd one, so the last stands. */
const ENOUGH = 4

/** The date nearest to a day in the series that runs through another. */
function nearestIn(series: IsoDate, cadence: Cadence, day: IsoDate): IsoDate {
  const after = nextOnOrAfter(series, cadence, day)
  const before = lastBefore(series, cadence, day)
  return daysBetween(before, day) < daysBetween(day, after) ? before : after
}

/** How far each of the latest days fell from a series, below 0 for before it: soonest first. */
const daysOff = (days: IsoDate[], series: IsoDate, cadence: Cadence) =>
  days
    .slice(-LATEST)
    .map((day) => ({ day, off: daysBetween(nearestIn(series, cadence, day), day) }))
    .sort((a, b) => a.off - b.off)

/** The middle one of a few: one odd day at either end never decides. */
const middleOf = <T>(sorted: T[]): T => sorted[Math.floor(sorted.length / 2)]!

/** When the next one is expected, from the days it came on before, oldest first. */
export function nextUsual(days: IsoDate[], cadence: Cadence): IsoDate {
  const last = days.at(-1)!
  const next = addCadence(last, cadence)
  if (days.length < ENOUGH) return next
  return nearestIn(middleOf(daysOff(days, last, cadence)).day, cadence, next)
}

/** Days this close to the usual one are the same day: a weekend, or a bank posting late. */
const SAME_DAY = 2

/**
 * How many days off its due date something is usually paid, below 0 for
 * before it. Null when that is about the day, when there are too few payments
 * to tell, or when more than one of them came on some other day.
 */
export function usuallyOff(days: IsoDate[], due: IsoDate, cadence: Cadence): number | null {
  if (days.length < ENOUGH) return null
  const latest = daysOff(days, due, cadence)
  const usual = middleOf(latest).off
  const odd = latest.filter(({ off }) => Math.abs(off - usual) > SAME_DAY)
  return Math.abs(usual) > SAME_DAY && odd.length <= 1 ? usual : null
}
