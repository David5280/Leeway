// What was out of the ordinary lately: what the holidays cost over a usual
// stretch as long, and the one-off purchases. Both are left out of every
// typical month (usualSpending.ts); here they are shown, with what setting a
// little aside from each paycheck would make of the next holidays. A tracked
// bill is neither, however new or big it is.

import type { Db } from '../db/pool.js'
import { addDays, dateParts, daysBetween, minDate, type IsoDate } from '../lib/dates.js'
import { cadenceOf, convertCadence, DAYS_PER_MONTH, type Cadence } from '../lib/periods.js'
import { listEveryBill } from './bills.js'
import type { CategoryTotal } from './budget.js'
import { listCategories, type Category } from './categories.js'
import { categoryTotalsByRange, type DateRange } from './categoryTotals.js'
import { paysBill } from './paysBill.js'
import { recentOf } from './projection.js'
import type { StoredTransaction } from './recurring.js'
import { periodConfig, type Settings } from './settings.js'
import { readSpendingHistory } from './spendingHistory.js'
import { merchantDisplayName } from './transactionName.js'
import {
  daysIn,
  holidaysOf,
  latestUsualDays,
  ONE_OFF_LEAST_CENTS,
  type Season,
} from './usualSpending.js'

/** Spending over some days beside what those days usually cost. */
interface Compared {
  spentCents: number
  usualCents: number
  extraCents: number
}

export interface HolidaySpending extends Compared {
  start: IsoDate
  /** The last day counted: the season's own last, or today while it is on. */
  through: IsoDate
  over: boolean
  /** Where most of the extra went, the most first. */
  categories: (Compared & { categoryId: string; name: string })[]
  /** What the same extra takes, set aside until the next holidays begin. */
  next: { start: IsoDate; perPeriodCents: number; cadence: Cadence }
}

export interface OneOff {
  name: string
  date: IsoDate
  amountCents: number
  categoryId: string | null
}

export interface UnusualSpending {
  holidays: HolidaySpending | null
  /** The latest first. */
  oneOffs: OneOff[]
}

/** The holidays are news until about this long after they end. */
const HOLIDAYS_SHOWN_DAYS = 90
/** A usual stretch is taken from this many days before them, and from no fewer than the least. */
const USUAL_DAYS = 56
const LEAST_USUAL_DAYS = 28
/** Categories named, and one-offs listed, at most. */
const MOST_LISTED = 4
const ONE_OFF_SHOWN_DAYS = 60

/** The holidays under way, or the last ones while they are still news; null otherwise. */
export function holidaysToReview(today: IsoDate): Season | null {
  const { year } = dateParts(today)
  const latest = [holidaysOf(year), holidaysOf(year - 1)].find((one) => one.start <= today)!
  return daysBetween(latest.end, today) <= HOLIDAYS_SHOWN_DAYS ? latest : null
}

/**
 * The holidays' days so far beside `usual` ones: each category's daily rate
 * over the usual days, times the days of the season. Null when they cost
 * little more than usual, which is worth no one's attention. Pure.
 */
export function compareHolidays(input: {
  season: Season
  today: IsoDate
  categories: Pick<Category, 'id' | 'name' | 'kind'>[]
  spent: CategoryTotal[]
  usual: { days: number; totals: CategoryTotal[] }
  cadence: Cadence
}): HolidaySpending | null {
  const { season, today, usual, cadence } = input
  const end = minDate(season.end, addDays(today, 1))
  const days = daysBetween(season.start, end)
  const centsOf = (totals: CategoryTotal[], id: string) =>
    totals.find((total) => total.categoryId === id)?.amountCents ?? 0
  const compared = input.categories
    .filter((category) => category.kind === 'expense')
    .map(({ id, name }) => {
      const spentCents = centsOf(input.spent, id)
      const usualCents = Math.round((centsOf(usual.totals, id) / usual.days) * days)
      return { categoryId: id, name, spentCents, usualCents, extraCents: spentCents - usualCents }
    })
  const sum = (key: keyof Compared) => compared.reduce((all, one) => all + one[key], 0)
  const extraCents = sum('extraCents')
  if (extraCents < ONE_OFF_LEAST_CENTS) return null
  const next = holidaysOf(dateParts(season.start).year + 1).start
  const months = daysBetween(today, next) / DAYS_PER_MONTH
  return {
    start: season.start,
    through: addDays(end, -1),
    over: today >= season.end,
    spentCents: sum('spentCents'),
    usualCents: sum('usualCents'),
    extraCents,
    categories: compared
      .filter((one) => one.extraCents > 0)
      .sort((a, b) => b.extraCents - a.extraCents)
      .slice(0, MOST_LISTED),
    next: {
      start: next,
      perPeriodCents: convertCadence(Math.round(extraCents / months), 'month', cadence),
      cadence,
    },
  }
}

/** What was out of the ordinary lately, as of today. */
export async function readUnusualSpending(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<UnusualSpending> {
  const past = await readSpendingHistory(db, settings, today)
  if (past === null) return { holidays: null, oneOffs: [] }
  const { found, masks } = past
  const tracked = await listEveryBill(db, today)
  const isBill = (one: StoredTransaction) => paysBill(one, tracked, masks)
  // The repeating charges already found hold the rest of the bills' payments.
  const bills = [...past.oneOffs, ...past.everyday].filter(isBill)
  const oneOffs = past.oneOffs.filter((one) => !bills.includes(one))
  const since = addDays(today, -ONE_OFF_SHOWN_DAYS)
  const listed = oneOffs
    .filter((one) => one.date >= since)
    .reverse()
    .slice(0, MOST_LISTED)
    .map((one) => ({
      name: merchantDisplayName(one, { masks }),
      date: one.date,
      amountCents: one.amountCents,
      categoryId: one.categoryId,
    }))

  const season = holidaysToReview(today)
  const usualRanges = season ? latestUsualDays(season.start, USUAL_DAYS, past.first) : []
  if (!season || daysIn(usualRanges) < LEAST_USUAL_DAYS) return { holidays: null, oneOffs: listed }
  const seasonRange: DateRange = { start: season.start, end: season.end }
  const [spent = [], ...usual] = await categoryTotalsByRange(
    db,
    [seasonRange, ...usualRanges],
    settings.includePending,
  )
  const holidays = compareHolidays({
    season,
    today,
    categories: await listCategories(db),
    // Bills and repeating charges are owed whatever the season; a big gift counts toward it.
    spent: recentOf([spent], found, bills, [seasonRange]).totals,
    usual: recentOf(usual, found, [...bills, ...oneOffs], usualRanges),
    cadence: cadenceOf(periodConfig(settings)),
  })
  return { holidays, oneOffs: listed }
}
