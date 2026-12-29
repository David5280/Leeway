// What the holidays cost over a usual stretch as long: the one comparison
// everything goes by. What was out of the ordinary shows it while it is news
// (unusualSpending.ts), and the rest of the year counts on it as a cost that
// comes once a year (sinkingFunds/detect.ts). Holidays that are over are read
// as of their end, so what they cost never drifts as the year goes by.

import type { Db } from '../db/pool.js'
import { addDays, dateParts, daysBetween, minDate, type IsoDate } from '../lib/dates.js'
import { listEveryBill } from './bills.js'
import type { CategoryTotal } from './budget.js'
import { listCategories, type Category } from './categories.js'
import { categoryTotalsByRange } from './categoryTotals.js'
import { notBought } from './notBought.js'
import { paysBill } from './paysBill.js'
import { usualOf, usualTotals } from './projection.js'
import type { Settings } from './settings.js'
import { readSpendingHistory } from './spendingHistory.js'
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
}

/** A usual stretch is taken from this many days before them, and from no fewer than the least. */
const USUAL_DAYS = 56
const LEAST_USUAL_DAYS = 28
/** Categories named at most. */
const MOST_LISTED = 4

/** The last holidays that are over. */
export function lastHolidays(today: IsoDate): Season {
  const { year } = dateParts(today)
  return [holidaysOf(year), holidaysOf(year - 1)].find((one) => one.end <= today)!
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
}): HolidaySpending | null {
  const { season, today, usual } = input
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
  }
}

/** What a year's holidays cost; null with too few usual days before them, or little more than usual. */
export async function readHolidays(
  db: Db,
  settings: Settings,
  season: Season,
  today: IsoDate,
): Promise<HolidaySpending | null> {
  const past = await readSpendingHistory(db, settings, minDate(today, season.end))
  const usualRanges = past ? latestUsualDays(season.start, USUAL_DAYS, past.first) : []
  if (!past || daysIn(usualRanges) < LEAST_USUAL_DAYS) return null
  const tracked = await listEveryBill(db, today)
  // The repeating charges already found hold the rest of the bills' payments.
  const owed = [...past.oneOffs, ...past.everyday].filter(
    (one) => notBought(one) || paysBill(one, tracked, past.masks),
  )
  const oneOffs = past.oneOffs.filter((one) => !owed.includes(one))
  const [spent = [], ...usual] = await categoryTotalsByRange(
    db,
    [season, ...usualRanges],
    settings.includePending,
  )
  return compareHolidays({
    season,
    today,
    categories: await listCategories(db),
    // Bills, card interest and repeating charges are owed whatever the season; a big gift counts toward it.
    spent: usualTotals([spent], past.found, owed, [season]),
    usual: usualOf(usual, past.found, [...owed, ...oneOffs], usualRanges),
  })
}
