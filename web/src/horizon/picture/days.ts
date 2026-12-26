// A line of days, for a drawing of the way to today: a value changes only on
// some of them, so each day in between stands at the last one before it. Pure.

import type { IsoDate } from '../../lib/dates'

/** The place of the point that stands for a day: the last one on it or before it. */
export function pointOn({ days }: { days: number[] }, day: number): number {
  const after = days.findIndex((one) => one > day)
  return after === -1 ? days.length - 1 : Math.max(0, after - 1)
}

/** The place where what the bank showed takes over from the estimate; 0 with no estimate. */
export function firstKnown({
  points,
  estimatedBefore,
}: {
  points: { date: IsoDate }[]
  /** Points before this day are estimates; null when none are. */
  estimatedBefore: IsoDate | null
}): number {
  if (!estimatedBefore) return 0
  return Math.max(
    0,
    points.findIndex((point) => point.date >= estimatedBefore),
  )
}
