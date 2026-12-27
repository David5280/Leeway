// The day a repeating charge is next expected: on its usual day, not simply one
// step after the last. A payment made late once, or moved by a weekend or a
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

/** When the next one is expected, from the days it came on before, oldest first. */
export function nextUsual(days: IsoDate[], cadence: Cadence): IsoDate {
  const last = days.at(-1)!
  const next = addCadence(last, cadence)
  if (days.length < ENOUGH) return next
  // Each day by how far it fell from the last one's series: the middle one is the usual.
  const daysOff = (day: IsoDate) => daysBetween(nearestIn(last, cadence, day), day)
  const latest = days.slice(-LATEST).sort((a, b) => daysOff(a) - daysOff(b))
  const usual = latest[Math.floor(latest.length / 2)]!
  return nearestIn(usual, cadence, next)
}
