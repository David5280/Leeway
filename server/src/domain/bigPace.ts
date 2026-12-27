// What big purchases (bigThings.ts) come to in a usual month. A few weeks
// hold too few of them to say: none in a quiet stretch, a trip and a repair
// in a dear one. So they count at the rate of the past year instead, and
// what of them fell in the usual days comes out of everyday spending, so
// each is counted once. Three kinds are counted elsewhere: what is known to
// come once a year (living.ts), what the holidays brought (holidays.ts), and
// a charge that repeats every month or sooner, which is no purchase: the usual
// days show what a rent with no bill to track it costs now, not what it was.

import type { Db } from '../db/pool.js'
import { addDays, maxDate, type IsoDate } from '../lib/dates.js'
import { PER_YEAR } from '../lib/periods.js'
import { accountMasks } from './accounts.js'
import { bigThingsBetween } from './bigThings.js'
import { listCategories } from './categories.js'
import type { DateRange } from './categoryTotals.js'
import { funTest, isChoice } from './funMoney.js'
import { firstTransactionDay } from './monthlyTotals.js'
import { findSeries, recentHistory, type StoredTransaction } from './recurring.js'
import type { Settings } from './settings.js'
import { daysIn, outsideSeasons } from './usualSpending.js'

const YEAR_DAYS = 365

/** Fewer ordinary days than this, about half a year, say too little about a year of them. */
const LEAST_DAYS = 160

export interface BigPace {
  /** A month's share of a year of them. */
  monthlyCents: number
  /** The part of it bought for fun, which the owner could choose to buy less of. */
  funMonthlyCents: number
  /** What came in the usual days, where everyday spending holds it. */
  landedCents: number
}

/** A big purchase, and whether it was for fun. */
type Bought = Pick<StoredTransaction, 'date' | 'amountCents'> & { fun: boolean }

const centsIn = (things: Bought[], ranges: DateRange[]) =>
  things
    .filter(({ date }) => ranges.some(({ start, end }) => start <= date && date < end))
    .reduce((sum, one) => sum + one.amountCents, 0)

/**
 * The pace of the big `things` seen from `first` through the day before
 * `today`. Null with too few ordinary days to go by. Pure.
 */
export function bigPace(
  things: Bought[],
  usualDays: DateRange[],
  first: IsoDate,
  today: IsoDate,
): BigPace | null {
  const yearStart = addDays(today, -YEAR_DAYS)
  const seen = outsideSeasons({ start: maxDate(first, yearStart), end: today })
  if (daysIn(seen) < LEAST_DAYS) return null
  // A history shorter than a year is scaled up to one, holidays aside.
  const ofYear = daysIn(outsideSeasons({ start: yearStart, end: today })) / daysIn(seen)
  const aMonth = (some: Bought[]) => Math.round((centsIn(some, seen) * ofYear) / 12)
  return {
    monthlyCents: aMonth(things),
    funMonthlyCents: aMonth(things.filter((one) => one.fun)),
    landedCents: centsIn(things, usualDays),
  }
}

/** The ids of the charges that repeat every month or sooner. */
async function steadyCharges(db: Db, today: IsoDate): Promise<Set<string>> {
  const history = await recentHistory(db, today)
  const steady = findSeries(history, today, await accountMasks(db)).filter(
    ({ series }) => PER_YEAR[series.cadence] >= PER_YEAR.month,
  )
  return new Set(steady.flatMap(({ charges }) => charges.map((charge) => charge.id)))
}

/** The ids of the categories that hold fun money. */
async function funCategories(db: Db, settings: Settings): Promise<Set<string>> {
  const categories = await listCategories(db)
  return new Set(categories.filter(funTest(categories, settings)).map(({ id }) => id))
}

/** The pace of big purchases, less the `yearly` charges counted on their own. */
export async function readBigPace(
  db: Db,
  settings: Settings,
  usualDays: DateRange[],
  yearly: StoredTransaction[],
  today: IsoDate,
): Promise<BigPace | null> {
  const first = (await firstTransactionDay(db)) ?? today
  const things = await bigThingsBetween(db, addDays(today, -YEAR_DAYS), today, today)
  const steady = await steadyCharges(db, today)
  const fun = await funCategories(db, settings)
  const yearlyIds = new Set(yearly.map((charge) => charge.id))
  const bought = things.filter((one) => !yearlyIds.has(one.id) && !steady.has(one.id))
  return bigPace(
    bought.map(({ date, amountCents, categoryId, providerCategoryDetailed: code }) => ({
      ...{ date, amountCents },
      fun: categoryId !== null && fun.has(categoryId) && isChoice(code),
    })),
    usualDays,
    first,
    today,
  )
}
