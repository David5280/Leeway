// Where to spend less so the pace ends inside the plan: one place, and how much
// less there. Works from get_spending_lately alone, so Spending asks the same in
// both looks. Pure.

import {
  lengthOf,
  type SpendingCategory,
  type SpendingLately,
} from '../../../server/src/domain/spendingDays'

/** A place that usually takes less than this is no help. */
const WORTH_ASKING_CENTS = 2_000

/** The one place to spend less so the stretch ends inside what it is held to. */
export interface Easing {
  name: string
  /** What it usually takes over the days still to come, and how many those are. */
  usualCents: number
  days: number
  /** How much less to spend there: no more than it usually takes. */
  lessCents: number
  /** How far past that still leaves it; 0 when it ends inside. */
  stillPastCents: number
}

/**
 * Where to spend less when the pace ends past the line: the biggest of the
 * things that are for fun, since taking the same off it is felt the least.
 * Null when the pace ends inside, or nothing for fun is big enough to help.
 */
export function easing({ stretches, categories }: SpendingLately): Easing | null {
  const running = stretches.at(-1)!
  const { limitCents, projectedCents } = running
  if (limitCents === null || projectedCents === null || projectedCents <= limitCents) return null
  const pastCents = projectedCents - limitCents
  // Counted as the projection counts them: today and the days after it.
  const days = lengthOf(running) - running.days.length + 1
  const toCome = (one: SpendingCategory) =>
    Math.round(((one.usualCents ?? 0) * days) / lengthOf(running))
  const biggest = categories
    .filter((one) => one.job === 'fun')
    .map((one) => ({ name: one.name, usualCents: toCome(one) }))
    .sort((a, b) => b.usualCents - a.usualCents)[0]
  if (!biggest || biggest.usualCents < WORTH_ASKING_CENTS) return null
  const lessCents = Math.min(pastCents, biggest.usualCents)
  return { ...biggest, days, lessCents, stillPastCents: pastCents - lessCents }
}
