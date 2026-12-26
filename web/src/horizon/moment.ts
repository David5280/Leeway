// The moment the owner is looking at: a day in the weeks ahead, a month on the
// way through their goals, or a year on the way to retirement. Moving along
// the picture changes it, and the readout beside the headline says how things
// stand then. Pure.

import { payoffMonth } from '../../../server/src/domain/payoff'
import { addDays, type IsoDate } from '../lib/dates'
import type { Horizon, Outcome } from './outcome'
import { heldAt, layersAt, owedOnDay, stretchOn, type DrawnStretch } from './picture/layers'

export type Moment =
  | { part: 'weeks'; day: number }
  | { part: 'goals'; month: number }
  /** How far along the way from the last goal to retirement, 0 to 1. */
  | { part: 'later'; along: number }

export const TODAY: Moment = { part: 'weeks', day: 0 }

/** How things stand on a day in the weeks ahead. */
export interface DayStanding {
  date: IsoDate
  heldCents: number
  owedCents: number
  funCents: number
  /** What is due that day. */
  due: { name: string; cents: number }[]
  /** Whether it falls in the paycheck with the least to spare. */
  tightest: boolean
  /** How far that day's paycheck falls short of what it has to cover; 0 when it does not. */
  shortCents: number
}

export function dayStanding(
  horizon: Horizon,
  outcome: Outcome,
  stretches: DrawnStretch[],
  day: number,
): DayStanding {
  const whole = Math.floor(day)
  const stretch = stretchOn(stretches, whole)
  const layers = stretch && layersAt(stretch, whole)
  return {
    date: addDays(horizon.today, whole),
    heldCents: layers ? heldAt(layers) : 0,
    owedCents: outcome.ahead ? owedOnDay(outcome.ahead.now.owedByMonth, whole) : 0,
    funCents: layers?.fun ?? 0,
    due: stretch?.due.filter((item) => item.day === whole) ?? [],
    tightest: stretch !== undefined && stretches.indexOf(stretch) === outcome.tightest,
    shortCents: Math.max(0, -(stretch?.spareCents ?? 0)),
  }
}

/** The first paycheck ahead that will not cover what is due from it; undefined when they all do. */
export const firstShort = (stretches: DrawnStretch[]): DrawnStretch | undefined =>
  stretches.find((stretch) => stretch.paid && stretch.spareCents < 0)

/** How things stand some months in. */
export interface MonthStanding {
  date: IsoDate
  owedCents: number
  savedCents: number
  monthlyCents: number
  /** The first entry on the list not done by then, by id; null once all are. */
  nextId: string | null
}

export function monthStanding(horizon: Horizon, outcome: Outcome, month: number): MonthStanding {
  const { now, order } = outcome.ahead!
  const last = (values: number[]) => values[Math.min(month, values.length - 1)] ?? 0
  const open = order.filter((id) => (now.doneIn[id] ?? Infinity) > month)
  return {
    date: payoffMonth(horizon.today, month)!,
    owedCents: last(now.owedByMonth),
    savedCents: last(now.savedByMonth),
    monthlyCents: horizon.ahead!.facts.monthlyCents,
    nextId: open[0] ?? null,
  }
}
