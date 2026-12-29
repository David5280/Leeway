// Where spending lands by the end of a budget period: what is spent so far,
// plus the recent daily rate for each day still to come and for what is left
// of today, plus the repeating charges due before it ends. The recent rate
// looks back over the last four weeks of whole days, whatever the period, so a
// projection does not start over every payday and one big purchase early in a
// period does not get stretched across all of it. Today is not in the rate: a
// morning with nothing spent yet says nothing about a day. A repeating charge
// (a car payment, a subscription) is taken out of that rate and kept on its
// own schedule instead: four weeks can hold two monthly charges, and a rate
// would spread them over days they never fall on. A one-off purchase is taken
// out too, and once a season of higher spending is over the rate skips its
// days (usualSpending.ts), so neither is expected again tomorrow. Pure, no
// database.

import { addDays, maxDate, minDate, type IsoDate } from '../lib/dates.js'
import { addCadence, type Cadence } from '../lib/periods.js'
import type { Bill } from './bills.js'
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
  /** The day the last one falls due, for a bill that ends; absent for one that goes on. */
  lastDate?: IsoDate | null
}

/** A tracked bill as it comes next: on its own due date, whatever its charges so far say. */
export const billCharge = (
  bill: Pick<Bill, 'categoryId' | 'cadence' | 'nextDueDate' | 'amountCents' | 'lastDueOn'>,
): ScheduledCharge => ({
  categoryId: bill.categoryId,
  cadence: bill.cadence,
  nextDate: bill.nextDueDate,
  amountCents: bill.amountCents,
  lastDate: bill.lastDueOn,
})

/**
 * Net amount per category over the recent days, repeating charges and one-off
 * purchases taken out, and how many days that covers. `scheduled` holds the
 * repeating charges.
 */
export interface UsualSpending {
  days: number
  totals: CategoryTotal[]
  scheduled: ScheduledCharge[]
}

/**
 * The usual spending of the days before today, RECENT_DAYS of them or fewer
 * when the history is shorter, and what today has taken so far, counted the
 * same way.
 */
export interface RecentSpending extends UsualSpending {
  today: CategoryTotal[]
}

/** Where the period would land, given what is spent and the days around today. */
export interface ProjectionInput {
  spentCents: number
  daysElapsed: number
  periodDays: number
  /** Net amount over the recent days before today, read the way spentCents is; null when there is no history. */
  recentCents: number | null
  recentDays: number
  /** What today has taken so far, counted the way recentCents is. */
  todayCents: number
  /** Repeating charges due from today until the period ends, read the way spentCents is. */
  scheduledCents: number
}

/**
 * Spent so far, plus the recent daily rate for each day after today and for
 * what today has not taken yet, plus the repeating charges still to come. With
 * no recent history it falls back to this period's own daily rate, stretched
 * across the period (no history means nothing repeats yet). The days ahead
 * never add less than nothing: a refund already in hand is in spentCents, and
 * none is expected to repeat.
 */
export function projectSpending(input: ProjectionInput): number {
  const { spentCents, daysElapsed, periodDays, recentCents, recentDays, scheduledCents } = input
  if (recentCents === null || recentDays <= 0) {
    return daysElapsed > 0 ? Math.round((spentCents / daysElapsed) * periodDays) : spentCents
  }
  const aDay = Math.max(0, recentCents / recentDays)
  const restOfToday = Math.max(0, aDay - Math.max(0, input.todayCents))
  const daysAfter = Math.max(0, periodDays - daysElapsed)
  return spentCents + Math.round(aDay * daysAfter + restOfToday) + scheduledCents
}

/**
 * The days a recent rate looks back over, ending with yesterday: the last
 * RECENT_DAYS, or since `first` in a shorter history. Once a season of higher
 * spending is over its days are skipped, further back for as many others, as
 * long as there are LEAST_USUAL_DAYS of them. While one is on, spending does
 * run higher, so its days count.
 */
export function recentDays(today: IsoDate, first: IsoDate): DateRange[] {
  const start = minDate(maxDate(addDays(today, -RECENT_DAYS), first), today)
  const latest = [{ start, end: today }]
  if (seasonAt(today)) return latest
  const usual = latestUsualDays(today, RECENT_DAYS, first)
  return daysIn(usual) >= LEAST_USUAL_DAYS ? usual : latest
}

/** Fewer days than this outside a season are too few to take a rate from. */
const LEAST_USUAL_DAYS = 14

/**
 * Usual spending over `ranges` of days, the charges of each repeating series
 * kept on its schedule instead (usualTotals). `totals` holds each range's, in
 * the ranges' order. A series comes next under its usual category.
 */
export function usualOf(
  totals: CategoryTotal[][],
  found: Found<PastTransaction>[],
  oneOffs: PastTransaction[],
  ranges: DateRange[],
): UsualSpending {
  const scheduled = found.map(({ series }) => ({
    categoryId: series.categoryId,
    cadence: series.cadence,
    nextDate: series.nextDate,
    amountCents:
      series.direction === 'out' ? series.typicalAmountCents : -series.typicalAmountCents,
  }))
  return { days: daysIn(ranges), totals: usualTotals(totals, found, oneOffs, ranges), scheduled }
}

/**
 * The totals of `ranges` as one, with one-off purchases and the charges of
 * each repeating series taken out, each out of the category it is filed
 * under, as the totals count it.
 */
export function usualTotals(
  totals: CategoryTotal[][],
  found: Found<PastTransaction>[],
  oneOffs: PastTransaction[],
  ranges: DateRange[],
): CategoryTotal[] {
  const within = ({ date }: PastTransaction) =>
    ranges.some((range) => date >= range.start && date < range.end)
  const taken = new Map<string | null, { cents: number; count: number }>()
  for (const charge of [...found.flatMap((one) => one.charges), ...oneOffs].filter(within)) {
    const sum = taken.get(charge.categoryId) ?? { cents: 0, count: 0 }
    taken.set(charge.categoryId, { cents: sum.cents + charge.amountCents, count: sum.count + 1 })
  }
  return addedUp(totals)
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
    const last = charge.lastDate ?? null
    const comes = (date: IsoDate) => date < end && (last === null || date <= last)
    for (let n = 0; comes(addCadence(charge.nextDate, charge.cadence, n)); n++) {
      cents += charge.amountCents
    }
    if (cents !== 0) {
      byCategory.set(charge.categoryId, (byCategory.get(charge.categoryId) ?? 0) + cents)
    }
  }
  return byCategory
}
