// Where spending lands by the end of a budget period: what is spent so far,
// plus the recent daily rate for each day still to come, plus the repeating
// charges due before it ends. The recent rate looks back over the last four
// weeks, whatever the period, so a projection does not start over every
// payday and one big purchase early in a period does not get stretched
// across all of it. A repeating charge (a car payment, a subscription) is
// taken out of that rate and kept on its own schedule instead: four weeks can
// hold two monthly charges, and a rate would spread them over days they never
// fall on. A one-off purchase is taken out too, and once a season of higher
// spending is over the rate skips its days (usualSpending.ts), so neither is
// expected again tomorrow. Pure, no database.

import { addDays, maxDate, type IsoDate } from '../lib/dates.js'
import { addCadence, type Cadence } from '../lib/periods.js'
import type { CategoryTotal } from './budget.js'
import type { DateRange } from './categoryTotals.js'
import type { Found, PastTransaction } from './recurringSeries.js'
import { daysIn, latestUsualDays, seasonAt } from './usualSpending.js'

/** How far back the recent daily rate looks: four weeks, about two paychecks. */
export const RECENT_DAYS = 28

/** A repeating charge or deposit, as recurring detection found it, and when it comes next. */
export interface ScheduledCharge {
  categoryId: string | null
  cadence: Cadence
  nextDate: IsoDate
  /** Signed as stored: positive for money out, negative for money in. */
  amountCents: number
}

/**
 * Net amount per category over the recent days (today included), repeating
 * charges and one-off purchases taken out, and how many days that covers:
 * RECENT_DAYS, or fewer when the history is shorter. `scheduled` holds the
 * repeating charges.
 */
export interface RecentSpending {
  days: number
  totals: CategoryTotal[]
  scheduled: ScheduledCharge[]
}

/** Where the period would land, given what is spent and the days around today. */
export interface ProjectionInput {
  spentCents: number
  daysElapsed: number
  periodDays: number
  /** Net amount over the recent days, read the way spentCents is; null when there is no history. */
  recentCents: number | null
  recentDays: number
  /** Repeating charges due from today until the period ends, read the way spentCents is. */
  scheduledCents: number
}

/**
 * Spent so far plus the recent daily rate for each day left, plus the
 * repeating charges still to come. With no recent history it falls back to
 * this period's own daily rate, stretched across the period (no history means
 * nothing repeats yet). The days ahead never add less than nothing: a refund
 * already in hand is in spentCents, and none is expected to repeat.
 */
export function projectSpending(input: ProjectionInput): number {
  const { spentCents, daysElapsed, periodDays, recentCents, recentDays, scheduledCents } = input
  const daysLeft = Math.max(0, periodDays - daysElapsed)
  if (recentCents === null || recentDays <= 0) {
    return daysElapsed > 0 ? Math.round((spentCents / daysElapsed) * periodDays) : spentCents
  }
  const steady = Math.max(0, Math.round((recentCents / recentDays) * daysLeft))
  return spentCents + steady + scheduledCents
}

/**
 * The days a recent rate looks back over, ending with today: the last
 * RECENT_DAYS, or since `first` in a shorter history. Once a season of higher
 * spending is over its days are skipped, further back for as many others, as
 * long as there are LEAST_USUAL_DAYS of them. While one is on, spending does
 * run higher, so its days count.
 */
export function recentDays(today: IsoDate, first: IsoDate): DateRange[] {
  const end = addDays(today, 1)
  const latest = [{ start: maxDate(addDays(end, -RECENT_DAYS), first), end }]
  if (seasonAt(today)) return latest
  const usual = latestUsualDays(end, RECENT_DAYS, first)
  return daysIn(usual) >= LEAST_USUAL_DAYS ? usual : latest
}

/** Fewer days than this outside a season are too few to take a rate from. */
const LEAST_USUAL_DAYS = 14

/**
 * Recent spending over `ranges` of days, with one-off purchases and the
 * charges of each repeating series taken out of the totals, and the series
 * kept on its schedule instead. Each charge comes out of the category it is
 * filed under, as the totals count it; a series comes next under its usual
 * category. `totals` holds each range's, in the ranges' order.
 */
export function recentOf(
  totals: CategoryTotal[][],
  found: Found<PastTransaction>[],
  oneOffs: PastTransaction[],
  ranges: DateRange[],
): RecentSpending {
  const within = ({ date }: PastTransaction) =>
    ranges.some((range) => date >= range.start && date < range.end)
  const taken = new Map<string | null, { cents: number; count: number }>()
  for (const charge of [...found.flatMap((one) => one.charges), ...oneOffs].filter(within)) {
    const sum = taken.get(charge.categoryId) ?? { cents: 0, count: 0 }
    taken.set(charge.categoryId, { cents: sum.cents + charge.amountCents, count: sum.count + 1 })
  }
  const steady = addedUp(totals)
    .map((total) => {
      const out = taken.get(total.categoryId) ?? { cents: 0, count: 0 }
      const left = total.amountCents - out.cents
      return {
        ...total,
        // A split charge is taken out of one category whole, which must not turn its spending to income.
        amountCents: total.amountCents > 0 ? Math.max(0, left) : left,
        count: total.count - out.count,
      }
    })
    .filter((total) => total.count > 0)
  const scheduled = found.map(({ series }) => ({
    categoryId: series.categoryId,
    cadence: series.cadence,
    nextDate: series.nextDate,
    amountCents:
      series.direction === 'out' ? series.typicalAmountCents : -series.typicalAmountCents,
  }))
  return { days: daysIn(ranges), totals: steady, scheduled }
}

/** Several ranges' totals as one, by category. */
function addedUp(byRange: CategoryTotal[][]): CategoryTotal[] {
  const sums = new Map<string | null, CategoryTotal>()
  for (const total of byRange.flat()) {
    const sum = sums.get(total.categoryId) ?? { ...total, amountCents: 0, count: 0 }
    sums.set(total.categoryId, {
      ...sum,
      amountCents: sum.amountCents + total.amountCents,
      count: sum.count + total.count,
    })
  }
  return [...sums.values()]
}

/**
 * What the repeating charges come to per category from their next date
 * until `end` (exclusive): every date of the series before then. A next date
 * already past is a charge running a little late, still to come.
 */
export function scheduledBefore(
  scheduled: ScheduledCharge[],
  end: IsoDate,
): Map<string | null, number> {
  const byCategory = new Map<string | null, number>()
  for (const charge of scheduled) {
    let cents = 0
    for (let n = 0; addCadence(charge.nextDate, charge.cadence, n) < end; n++) {
      cents += charge.amountCents
    }
    if (cents !== 0) {
      byCategory.set(charge.categoryId, (byCategory.get(charge.categoryId) ?? 0) + cents)
    }
  }
  return byCategory
}
