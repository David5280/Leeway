// What counts as usual spending: the one place that tells everyday spending
// from a season that always costs more and from a one-off purchase. Every
// projection goes by it, so a December of gifts or one new couch never reads
// as how the owner spends. A typical month as lived (profile/income.ts) keeps
// its one-offs, as some big thing comes most months (bigThings.ts). Pure.
//
//   - Seasonal: the weeks of holiday shopping (seasonAt). They are left out
//     of what is usual once there are enough other days to go by.
//   - One-off: a purchase far bigger than others in its category, when few
//     that big came lately (oneOffsIn).
//   - Usual: everything else, on the days outside a season.
//
// The money is still counted wherever it was spent. Only what is expected of
// the days ahead leaves it out.

import { addDays, dateParts, daysBetween, makeDate, minDate, type IsoDate } from '../lib/dates.js'
import { median } from '../lib/money.js'
import type { DateRange } from './categoryTotals.js'
import type { PastTransaction } from './recurringSeries.js'

/** A stretch of the year when spending runs higher; `end` is exclusive, like a DateRange's. */
export interface Season extends DateRange {
  name: 'holidays'
}

/** Holiday shopping: from the week before Thanksgiving through Christmas Day. */
const HOLIDAYS = { fromMonth: 11, fromDay: 20, untilMonth: 12, untilDay: 26 }

/** A year's holidays. */
export const holidaysOf = (year: number): Season => ({
  name: 'holidays',
  start: makeDate(year, HOLIDAYS.fromMonth, HOLIDAYS.fromDay),
  end: makeDate(year, HOLIDAYS.untilMonth, HOLIDAYS.untilDay),
})

/** The season a day falls in, if any. */
export function seasonAt(day: IsoDate): Season | null {
  const season = holidaysOf(dateParts(day).year)
  return day >= season.start && day < season.end ? season : null
}

/** The parts of a range outside any season, oldest first. */
export function outsideSeasons({ start, end }: DateRange): DateRange[] {
  const parts: DateRange[] = []
  let day = start
  while (day < end) {
    const season = seasonAt(day)
    if (season) {
      day = season.end
      continue
    }
    // On to the next season's first day, or the end of the range.
    let next = day
    while (next < end && !seasonAt(next)) next = addDays(next, 1)
    parts.push({ start: day, end: next })
    day = next
  }
  return parts
}

/** The days in a set of ranges. */
export const daysIn = (ranges: DateRange[]): number =>
  ranges.reduce((sum, range) => sum + daysBetween(range.start, range.end), 0)

/**
 * The latest `want` days outside a season, before `end` and never before
 * `first`, oldest first: fewer when the history holds fewer.
 */
export function latestUsualDays(end: IsoDate, want: number, first: IsoDate): DateRange[] {
  const parts: DateRange[] = []
  let left = want
  for (const part of outsideSeasons({ start: minDate(first, end), end }).reverse()) {
    if (left === 0) break
    const take = Math.min(left, daysBetween(part.start, part.end))
    parts.unshift({ start: addDays(part.end, -take), end: part.end })
    left -= take
  }
  return parts
}

/** A one-off is at least this much: under it, a single purchase changes no plan. */
export const ONE_OFF_LEAST_CENTS = 20_000

/** And at least this many times what a purchase in its category usually costs. */
const ONE_OFF_TIMES = 5

/** With this many others at least half its size in ONE_OFF_DAYS, big purchases are how the category goes. */
const ONE_OFF_MOST_LIKE_IT = 2
const ONE_OFF_DAYS = 90

/** Too few purchases in a category say nothing about its usual one, so every category's stand in. */
const LEAST_PURCHASES = 5

/**
 * The one-off purchases among these, oldest first. `purchases` is the history,
 * oldest first, with repeating charges already taken out: a yearly insurance
 * bill is big and rare, but it is expected.
 */
export function oneOffsIn<T extends PastTransaction>(purchases: T[]): T[] {
  const spent = purchases.filter((purchase) => purchase.amountCents > 0)
  const usualOf = (group: T[]) => median(group.map((purchase) => purchase.amountCents))
  const categories = [...new Set(spent.map((purchase) => purchase.categoryId))]
  return categories
    .flatMap((categoryId) => {
      const group = spent.filter((purchase) => purchase.categoryId === categoryId)
      const usualCents = usualOf(group.length >= LEAST_PURCHASES ? group : spent)
      const least = Math.max(ONE_OFF_LEAST_CENTS, usualCents * ONE_OFF_TIMES)
      return group.filter((one) => one.amountCents >= least && isRare(one, group))
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Whether few purchases near this one's size came in the ONE_OFF_DAYS either side of it. */
function isRare(purchase: PastTransaction, group: PastTransaction[]): boolean {
  const likeIt = group.filter(
    (other) =>
      other !== purchase &&
      other.amountCents * 2 >= purchase.amountCents &&
      Math.abs(daysBetween(purchase.date, other.date)) <= ONE_OFF_DAYS,
  )
  return likeIt.length <= ONE_OFF_MOST_LIKE_IT
}
