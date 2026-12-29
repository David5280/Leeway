// Whether the spending limit's money lasts as long as it has to: what a day
// usually costs, the day it runs out at that pace, and how much less a day
// makes it last. And the one warning about it, worded once for Home, the
// check-in and the notifications. Pure.

import { addDays, type IsoDate } from '../lib/dates.js'
import type { AlertFormat } from './accountAlerts.js'
import type { SpendingLimit } from './spendingLimit.js'

/** What the pace is read from. */
type Limit = Omit<SpendingLimit, 'parts'>

/** The days the money still has to last, counting today. */
export const daysToGo = ({ days, cumulative }: Limit): number => days - cumulative.length + 1

/**
 * What the owner usually spends on each day still to come before the limit
 * ends, repeating charges among them, as the limit projects it; null with no
 * limit, or on its last day.
 */
export function usualDayCents(limit: Limit | null): number | null {
  if (limit === null) return null
  const daysAhead = daysToGo(limit) - 1
  if (daysAhead <= 0) return null
  return Math.round((limit.projectedCents - limit.spentCents) / daysAhead)
}

/** How much less to spend each day, today among them, to end inside the limit, to the next dollar; 0 when the pace does. */
export function lessPerDayCents(limit: Limit): number {
  const pastCents = limit.projectedCents - limit.limitCents
  return Math.ceil(Math.max(0, pastCents) / daysToGo(limit) / 100) * 100
}

/**
 * The first day the money left does not cover at the usual pace; null when it
 * lasts, and once it is spent already.
 */
export function runsOutOn(limit: Limit): IsoDate | null {
  const usual = usualDayCents(limit)
  const lasts = limit.projectedCents <= limit.limitCents
  if (usual === null || lasts || limit.leftCents < 0) return null
  const today = addDays(limit.end, 1 - daysToGo(limit))
  return addDays(today, Math.floor(limit.leftCents / usual) + 1)
}

/** Ending this far past the limit is worth a warning: a pace is never exact. */
const WARN_PAST_PERCENT = 10

/** The share of the days that pass before a pace is warned about, so a payday's big shop says nothing. */
const WARN_AFTER = 0.2

/** A paycheck's spending money running short, or spent. */
export interface LimitWarning {
  level: 'short' | 'past'
  message: string
  /** The same for a locked screen: no amounts. */
  pushBody: string
}

/**
 * The warning the paycheck plan's spending money calls for now, if any.
 * Before a plan is kept the budgets are the limit, and each warns for itself.
 */
export function limitWarning(
  limit: Limit | null,
  { money, date }: AlertFormat,
): LimitWarning | null {
  if (limit?.by !== 'plan') return null
  const end = date(limit.end)
  if (limit.leftCents < 0) {
    return {
      level: 'past',
      message: `Spending is ${money(-limit.leftCents)} past this paycheck's spending money. Anything more through ${end} comes out of the next one.`,
      pushBody: "This paycheck's spending money is spent.",
    }
  }
  const day = runsOutOn(limit)
  if (day === null || !worthWarning(limit)) return null
  return {
    level: 'short',
    message: `At the usual pace, this paycheck's spending money runs out around ${date(day)}. About ${money(lessPerDayCents(limit))} a day less makes it last through ${end}.`,
    pushBody: "This paycheck's spending money may run out before payday.",
  }
}

/** Whether the pace ends far enough past the limit, with enough days behind it to go by. */
function worthWarning({ projectedCents, limitCents, cumulative, days }: Limit): boolean {
  const farPast = (projectedCents - limitCents) * 100 >= limitCents * WARN_PAST_PERCENT
  return limitCents > 0 && farPast && cumulative.length >= days * WARN_AFTER
}
