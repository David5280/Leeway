// What an account's page draws from its past balances: the line of days, what
// has changed over it, and the least it held lately. Pure.

import type { AccountHistory, BalanceOn } from '../../../../server/src/domain/accountHistory'
import { daysBetween, type IsoDate } from '../../lib/dates'
import { pointOn } from '../wealth/behind'

export interface Balances {
  /** Each day the balance changed, oldest first, ending with today's own. */
  points: BalanceOn[]
  /** How many days each point is after the first. */
  days: number[]
  /** Points before this day are estimates; null when none are. */
  estimatedBefore: IsoDate | null
}

/** The line of days, or null while there are fewer than two to draw. */
export function balancesOf(
  { points: past, estimatedBefore }: AccountHistory,
  balanceCents: number | null,
  today: IsoDate,
): Balances | null {
  const before = past.filter((point) => point.date < today)
  if (before.length === 0 || balanceCents === null) return null
  const points = [...before, { date: today, balanceCents }]
  const first = points[0]!.date
  return { points, days: points.map((point) => daysBetween(first, point.date)), estimatedBefore }
}

/** What the balance was at the start of the line, and what it has moved by since. */
export function changeSince({ points }: Balances): { from: IsoDate; cents: number } {
  const first = points[0]!
  return { from: first.date, cents: points.at(-1)!.balanceCents - first.balanceCents }
}

/** How far back "lately" reaches: three months, so every bill has come at least once. */
export const LATELY_DAYS = 90

/** The least the account held lately. */
export interface Least {
  /** The day it was last this low. */
  date: IsoDate
  cents: number
  /** Where lately starts, counted in days from the first. */
  fromDay: number
}

/** The least held in the last LATELY_DAYS, or null with fewer days known than that. */
export function leastLately(balances: Balances): Least | null {
  const fromDay = balances.days.at(-1)! - LATELY_DAYS
  if (fromDay < 0) return null
  // The balance held when lately started counts, though it was reached before.
  const lately = balances.points.slice(pointOn(balances, fromDay))
  const least = lately.reduce((low, one) => (one.balanceCents <= low.balanceCents ? one : low))
  return { date: least.date, cents: least.balanceCents, fromDay }
}
