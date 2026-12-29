// The last part of the picture: how the free money, and each loan's payment once
// it ends, could grow each year once the list is done, as a low, middle and high case. Pure.

import { freeLater, listDoneIn, type LaterFacts } from '../../../../server/src/domain/horizon/later'
import { atUsual } from '../../../../server/src/domain/retirement/freeMoney'
import type { Band } from '../../../../server/src/domain/retirement/projection'
import { freedBy } from '../../../../server/src/domain/retirement/stopping'
import type { Ahead } from '../outcome'

export interface LaterPoint extends Band {
  /** Months from today. */
  month: number
}

/** Enough points for a smooth curve. */
const POINTS = 24

/** The fan from the month the list is done to retirement; null when there is no such stretch. */
export function laterFan(facts: LaterFacts, ahead: Pick<Ahead, 'doneIn'>): LaterPoint[] | null {
  const from = listDoneIn(ahead)
  if (from === null || from >= facts.monthsToGo) return null
  const free = freeLater(facts, ahead)
  const months = facts.monthsToGo - from
  return Array.from({ length: POINTS + 1 }, (_, index) => {
    const month = from + Math.round((months * index) / POINTS)
    return { month, ...freedBy(free, month, facts) }
  })
}

/** The middle case at the usual pace, on the fan's own months: nothing until its list is done, later than the plan's. */
export const usualMiddle = (
  facts: LaterFacts,
  usual: { monthlyCents: number; ahead: Pick<Ahead, 'doneIn'> },
  fan: LaterPoint[],
): number[] => {
  const free = freeLater(atUsual(facts, usual.monthlyCents), usual.ahead)
  return fan.map(({ month }) => freedBy(free, month, facts).mid)
}

/** The point a share of the way along the fan, 0 to 1. */
export function pointAlong(fan: LaterPoint[], along: number): LaterPoint {
  const at = Math.round(Math.min(1, Math.max(0, along)) * (fan.length - 1))
  return fan[at]!
}
