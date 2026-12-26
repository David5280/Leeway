// Where each entry on the owner's list stands along the months ahead, and
// where a dragged one would land in the list. Pure.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { movedTo, type Horizon, type Outcome } from '../outcome'
import { REACH, shortened, textWidth } from './scale'

export interface GoalMark {
  id: string
  name: string
  /** The month it is done; null when it never is at this pace. */
  month: number | null
}

/** The axis never covers fewer months, so a quick finish reads as quick. */
const LEAST_MONTHS = 12
/** Nor more, or everything near would be squeezed at the start. */
const MOST_MONTHS = 120
/** Months kept past the last mark, so it does not sit on the edge. */
const PAST_LAST = 2
/** Between a marker and its name, and between the name and its date, in pixels. */
export const NAME_GAP = 14
export const DATE_GAP = 7
/** The most of a name shown beside its marker. */
const NAME_ROOM = 150

/** What the entry for the cards and loans is called. */
export const CARDS_NAME = 'Debt paid off'

/** The name of an entry on the list. */
export function entryName(horizon: Horizon, id: string): string {
  if (id === CARDS) return CARDS_NAME
  return horizon.ahead?.facts.goals.find((goal) => goal.id === id)?.name ?? ''
}

/** Every entry still to be done, soonest first. */
export function goalMarks(horizon: Horizon, outcome: Outcome): GoalMark[] {
  const { order, now } = outcome.ahead!
  return order
    .map((id) => ({ id, name: entryName(horizon, id), month: now.doneIn[id] ?? null }))
    .filter((mark) => mark.month !== 0)
    .sort((a, b) => (a.month ?? Infinity) - (b.month ?? Infinity))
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

/** A marker with its place: across, how high (0 the lowest lane), and which side its name is on. */
export interface PlacedMark extends GoalMark {
  x: number
  lane: number
  /** Its name, cut to the room it has, and its date. */
  shown: string
  date: string
  left: boolean
  /** Where the marker and its name start and end across the drawing. */
  from: number
  to: number
}

/**
 * The markers, each in the lowest lane where it covers no other, name and all.
 * One with no lane free is left out: the owner's list under the picture has
 * every goal.
 */
export function placedMarks(
  marks: GoalMark[],
  { x, width, lanes }: { x: (month: number | null) => number; width: number; lanes: number },
  doneDate: (month: number | null) => string,
): PlacedMark[] {
  const placed: PlacedMark[] = []
  for (const mark of marks) {
    const at = x(mark.month)
    const date = doneDate(mark.month)
    const besides = NAME_GAP + DATE_GAP + textWidth(date)
    const wanted = besides + Math.min(NAME_ROOM, textWidth(mark.name))
    // To the left, where the line is lower, unless there is more room on the right.
    const left = at >= wanted || at > width / 2
    const room = left ? at : width - at
    const shown = shortened(mark.name, Math.min(NAME_ROOM, room - besides))
    const reach = besides + textWidth(shown)
    const [from, to] = left ? [at - reach, at + REACH] : [at - REACH, at + reach]
    const clear = (lane: number) =>
      placed.every((other) => other.lane !== lane || to <= other.from || from >= other.to)
    const lane = Array.from({ length: lanes }, (_, index) => index).find(clear)
    if (lane !== undefined) placed.push({ ...mark, x: at, lane, shown, date, left, from, to })
  }
  return placed
}
