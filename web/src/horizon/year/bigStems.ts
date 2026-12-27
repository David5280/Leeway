// Where each big thing of a year stands in its drawing (Stems.tsx), and which
// ones to name. Pure.

import { daysBetween } from '../../../../server/src/lib/dates'
import type { Output } from '../../api/client'
import { place } from '../picture/scale'

export type BigThingsData = Output<'get_big_things'>
export type BigThing = BigThingsData['things'][number]

/** The biggest ones named beside the drawing. */
const NAMED = 5
/** Room at each end, so a stem on the first or last day is whole. */
const EDGE = 4

/** How far across the drawing a day of the year is. */
export const acrossYear = (date: string, year: number, width: number): number =>
  place(
    daysBetween(`${year}-01-01`, date),
    0,
    daysBetween(`${year}-01-01`, `${year}-12-31`),
    EDGE,
    width - EDGE,
  )

/** The place in the list of the one nearest to `x`. */
export function nearestTo(things: BigThing[], year: number, x: number, width: number): number {
  const away = things.map(({ date }) => Math.abs(acrossYear(date, year, width) - x))
  return away.indexOf(Math.min(...away))
}

/** The biggest few, the most first. */
export const biggest = (things: BigThing[]): BigThing[] =>
  [...things].sort((a, b) => b.amountCents - a.amountCents).slice(0, NAMED)

/** How many calendar months had at least one. */
export const monthsWithOne = (things: BigThing[]): number =>
  new Set(things.map(({ date }) => date.slice(0, 7))).size
