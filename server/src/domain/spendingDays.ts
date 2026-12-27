// Everyday spending as days: what each one held, how they climb over a
// stretch, and what the same days usually cost. Free of the database, so the
// app draws and compares with the very rules the server reads by. Pure.

import { addDays, daysBetween, minDate, type IsoDate } from '../lib/dates.js'
import type { DateRange } from './categoryTotals.js'
import type { LimitBy } from './spendingLimit.js'
import { daysIn, latestUsualDays } from './usualSpending.js'

/** What money spent in a category is for: essentials, fun, or not known until it is sorted. */
export type SpendingJob = 'everyday' | 'fun' | 'unsorted'

export interface SpendingCategory {
  /** Null for spending not sorted yet. */
  categoryId: string | null
  name: string
  job: SpendingJob
  /** What the running stretch usually costs here, whole; null with too few usual days to say. */
  usualCents: number | null
  /** The part of usualCents that goes on purchases too small to count as big ones (bigThings.ts). */
  usualSmallCents: number | null
}

/** One category's part of a day; below zero when refunds outran it. */
export interface DayPart {
  categoryId: string | null
  cents: number
}

export interface SpendingDay {
  date: IsoDate
  spent: DayPart[]
}

/** The days between two paydays, or a budget period where no plan is kept. */
export interface SpendingStretch {
  start: IsoDate
  /** The last day it covers. */
  end: IsoDate
  /** What it was held to; null where nothing was planned. */
  limitCents: number | null
  spentCents: number
  /** What will be spent by its end; null once it is over, or with no limit. */
  projectedCents: number | null
  /** Each day so far, from its first. */
  days: SpendingDay[]
}

export interface SpendingLately {
  today: IsoDate
  /** What the running stretch is held to: a paycheck plan, the budgets, or nothing yet. */
  by: LimitBy | null
  categories: SpendingCategory[]
  /** Oldest first; the last is the one running. */
  stretches: SpendingStretch[]
}

type ByCategory = ReadonlyMap<string | null, number>

/** Each day's own spending, from what was spent by the end of each. */
export function daysOf(start: IsoDate, soFar: ByCategory[]): SpendingDay[] {
  return soFar.map((now, i) => {
    const before = soFar[i - 1]
    // A category's payments and refunds can only add to the map, never leave it.
    const spent = [...now].flatMap(([categoryId, cents]) => {
      const added = cents - (before?.get(categoryId) ?? 0)
      return added === 0 ? [] : [{ categoryId, cents: added }]
    })
    return { date: addDays(start, i), spent }
  })
}

/** What was spent in each category over some days. */
export function spentIn(days: SpendingDay[]): Map<string | null, number> {
  const all = new Map<string | null, number>()
  for (const { categoryId, cents } of days.flatMap((day) => day.spent)) {
    all.set(categoryId, (all.get(categoryId) ?? 0) + cents)
  }
  return all
}

/** Usual spending is taken from the latest days outside a season, this many, and from no fewer than the least. */
const USUAL_DAYS = 56
const LEAST_USUAL_DAYS = 28

/**
 * What a day usually costs in each category, from the days before `end`:
 * the holidays and one-off purchases left out, as in every typical month
 * (usualSpending.ts). Null with too few such days.
 */
export function usualADay(
  days: SpendingDay[],
  end: IsoDate,
  oneOffs: (DayPart & { date: IsoDate })[],
): Map<string | null, number> | null {
  const [first] = days
  if (!first) return null
  const ranges = latestUsualDays(end, USUAL_DAYS, minDate(first.date, end))
  const count = daysIn(ranges)
  if (count < LEAST_USUAL_DAYS) return null
  const isUsual = ({ date }: { date: IsoDate }) => ranges.some((range) => within(date, range))
  const spent = spentIn([
    ...days.filter(isUsual),
    ...oneOffs
      .filter(isUsual)
      .map(({ date, categoryId, cents }) => ({ date, spent: [{ categoryId, cents: -cents }] })),
  ])
  return new Map([...spent].map(([id, cents]) => [id, Math.max(0, cents) / count]))
}

const within = (date: IsoDate, { start, end }: DateRange) => date >= start && date < end

/** How many days a stretch covers, those still to come included. */
export const lengthOf = ({ start, end }: Pick<SpendingStretch, 'start' | 'end'>): number =>
  daysBetween(start, end) + 1
