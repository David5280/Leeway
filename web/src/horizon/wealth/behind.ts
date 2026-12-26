// The way to today: net worth and what is owed on each day known, both on one
// scale, so a debt that grows is seen to pull the line above it down. Pure.

import type { NetWorth, NetWorthPoint } from '../../../../server/src/domain/netWorth'
import type { IsoDate } from '../../lib/dates'

export interface Behind {
  /** One point per day a balance changed, oldest first, ending with today's own figures. */
  points: NetWorthPoint[]
  /** How many days each point is after the first. */
  days: number[]
  /** Points before this day are estimates; null when none are. */
  estimatedBefore: IsoDate | null
}

const DAY_MS = 86_400_000
const daysBetween = (from: IsoDate, to: IsoDate) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)

/** The way to today, or null while there are fewer than two days to draw. */
export function behindOf(worth: NetWorth, today: IsoDate): Behind | null {
  const { netWorthCents, assetsCents, liabilitiesCents, history, estimatedBefore } = worth
  // The last day recorded can be days ago, and today is what the accounts hold now.
  const before = history.filter((point) => point.date < today)
  if (before.length === 0) return null
  const points = [...before, { date: today, netWorthCents, assetsCents, liabilitiesCents }]
  const first = points[0]!.date
  return { points, days: points.map((point) => daysBetween(first, point.date)), estimatedBefore }
}

/** The place of the point that stands for a day: the last one on it or before it. */
export function pointOn({ days }: Behind, day: number): number {
  const after = days.findIndex((one) => one > day)
  return after === -1 ? days.length - 1 : Math.max(0, after - 1)
}

/** What a year has changed, or the whole time known when that is shorter. */
export interface YearChange {
  from: NetWorthPoint
  worthCents: number
  ownedCents: number
  owedCents: number
}

const YEAR_DAYS = 365

export function yearChange(behind: Behind): YearChange {
  const { points, days } = behind
  const from = points[pointOn(behind, days.at(-1)! - YEAR_DAYS)]!
  const now = points.at(-1)!
  return {
    from,
    worthCents: now.netWorthCents - from.netWorthCents,
    ownedCents: now.assetsCents - from.assetsCents,
    owedCents: now.liabilitiesCents - from.liabilitiesCents,
  }
}

/** The least and most a line reaches. */
export interface Reach {
  least: number
  most: number
}

const reachOf = (values: number[]): Reach => ({
  least: Math.min(...values),
  most: Math.max(...values),
})

/** How far each line reaches, and the pixels a cent is on both. */
export interface BehindScale {
  worth: Reach
  owed: Reach
  perCent: number
}

/** What is owed is drawn from nothing up, unless it never comes near nothing, like a mortgage. */
const NEAR_NOTHING = 0.5

/** The one scale on which both lines fit in `height` pixels. */
export function behindScale(points: NetWorthPoint[], height: number): BehindScale {
  const worth = reachOf(points.map((point) => point.netWorthCents))
  const owed = reachOf(points.map((point) => point.liabilitiesCents))
  if (owed.least < owed.most * NEAR_NOTHING) owed.least = 0
  const span = worth.most - worth.least + (owed.most - owed.least)
  return { worth, owed, perCent: height / Math.max(1, span) }
}
