// Where each entry on the owner's list stands along the months ahead, and
// where a dragged one would land in the list. Pure.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { movedTo, type Horizon, type Outcome } from '../outcome'

export interface GoalMark {
  id: string
  name: string
  /** The month it is done; null when it never is at this pace. */
  month: number | null
  /** How high its marker stands, 0 the lowest, so names never cover each other. */
  lane: number
}

/** The axis never covers fewer months, so a quick finish reads as quick. */
const LEAST_MONTHS = 12
/** Nor more, or everything near would be squeezed at the start. */
const MOST_MONTHS = 120
/** Months kept past the last mark, so it does not sit on the edge. */
const PAST_LAST = 2
/** Markers stand at one of this many heights. */
export const LANES = 5

/** What the entry for the cards and loans is called. */
export const CARDS_NAME = 'Debt paid off'

/** The name of an entry on the list. */
export function entryName(horizon: Horizon, id: string): string {
  if (id === CARDS) return CARDS_NAME
  return horizon.ahead?.facts.goals.find((goal) => goal.id === id)?.name ?? ''
}

/** Every entry still to be done, soonest first, each a lane above the one before. */
export function goalMarks(horizon: Horizon, outcome: Outcome): GoalMark[] {
  const { order, now } = outcome.ahead!
  return order
    .map((id) => ({ id, name: entryName(horizon, id), month: now.doneIn[id] ?? null }))
    .filter((mark) => mark.month !== 0)
    .sort((a, b) => (a.month ?? Infinity) - (b.month ?? Infinity))
    .map((mark, index) => ({ ...mark, lane: index % LANES }))
}

/** How many months the axis covers. */
export function monthsShown(marks: GoalMark[]): number {
  const done = marks.flatMap((mark) => (mark.month === null ? [] : [mark.month]))
  const never = marks.some((mark) => mark.month === null)
  const last = Math.max(0, ...done) + PAST_LAST
  return Math.min(MOST_MONTHS, Math.max(LEAST_MONTHS, never ? last * 1.3 : last))
}

/** The list once an entry is dropped at a month: after everything done before then. */
export function orderDroppedAt(
  order: string[],
  marks: GoalMark[],
  id: string,
  month: number,
): string[] {
  const before = marks.filter((mark) => mark.id !== id && mark.month !== null && mark.month < month)
  const rest = order.filter((one) => one !== id)
  const last = Math.max(-1, ...before.map((mark) => rest.indexOf(mark.id)))
  return movedTo(order, id, last + 1)
}
