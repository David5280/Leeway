// Why everyday spending changed: buying more often, or paying more each time.
// The last eight ordinary weeks beside the eight before them, category by
// category, with bills, holidays and one-offs aside (usualSpending.ts). A rise
// from habit and one from prices call for different answers, and a total alone
// never says which it was.
//
// A category's change is split between the two so the parts always add up to
// it: each part is its own change times the average of the other across both
// stretches.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { perMonth } from '../lib/periods.js'
import { listCategories, type Category } from './categories.js'
import type { DateRange } from './categoryTotals.js'
import type { PastTransaction } from './recurringSeries.js'
import type { Settings } from './settings.js'
import { readSpendingHistory } from './spendingHistory.js'
import { daysIn, latestUsualDays } from './usualSpending.js'

/** Eight weeks each: long enough for a habit to show, short enough to be news. */
export const DRIVER_DAYS = 56

/** A change under this much a month is noise. */
const LEAST_CHANGE_CENTS = 2_000
const MOST_LISTED = 5

/** The bank's codes for money paid because of a debt or an account, not to buy something. */
export const NOT_BOUGHT = new Set(['BANK_FEES', 'LOAN_PAYMENTS'])

/** How a category was bought in one stretch. */
export interface Buying {
  /** Purchases in the whole stretch. */
  count: number
  /** What one usually came to, with money given back taken off. */
  eachCents: number
}

/** Every amount is a month's worth; below 0 is less than before. */
export interface SpendingDriver {
  categoryId: string
  name: string
  changeCents: number
  /** The part of the change from buying more or less often. */
  oftenCents: number
  /** The part from each purchase costing more or less. */
  priceCents: number
  now: Buying
  before: Buying
}

export interface SpendingDrivers {
  /** Days in each stretch. */
  days: number
  /** The first day of each. */
  since: { now: IsoDate; before: IsoDate }
  /** All everyday spending, listed or not. */
  changeCents: number
  /** The biggest changes first, up or down. */
  drivers: SpendingDriver[]
}

type Purchase = Pick<
  PastTransaction,
  'date' | 'amountCents' | 'categoryId' | 'providerCategoryPrimary'
>

const within = (ranges: DateRange[]) => (purchase: Purchase) =>
  ranges.some(({ start, end }) => start <= purchase.date && purchase.date < end)

function buyingOf(purchases: Purchase[]) {
  const cents = Math.max(
    0,
    purchases.reduce((sum, one) => sum + one.amountCents, 0),
  )
  const count = purchases.filter((one) => one.amountCents > 0).length
  return { cents, count, each: count === 0 ? null : cents / count }
}

/** One category's change and its two parts. Pure. */
export function driverOf(
  { id, name }: Pick<Category, 'id' | 'name'>,
  nowBought: Purchase[],
  beforeBought: Purchase[],
): SpendingDriver {
  const [now, before] = [buyingOf(nowBought), buyingOf(beforeBought)]
  // Bought in one stretch alone, there is no other price to compare: it is all how often.
  const nowEach = now.each ?? before.each ?? 0
  const beforeEach = before.each ?? nowEach
  const changeCents = perMonth(now.cents - before.cents, DRIVER_DAYS)
  const often = ((now.count - before.count) * (nowEach + beforeEach)) / 2
  const oftenCents = perMonth(often, DRIVER_DAYS)
  return {
    ...{ categoryId: id, name, changeCents, oftenCents, priceCents: changeCents - oftenCents },
    now: { count: now.count, eachCents: Math.round(nowEach) },
    before: { count: before.count, eachCents: Math.round(beforeEach) },
  }
}

/** Every category's change, the biggest first, from everyday purchases alone. Pure. */
export function spendingDriversOf(
  purchases: Purchase[],
  categories: Pick<Category, 'id' | 'name' | 'kind'>[],
  now: DateRange[],
  before: DateRange[],
): SpendingDrivers {
  const bought = purchases.filter((one) => !NOT_BOUGHT.has(one.providerCategoryPrimary ?? ''))
  const [inNow, inBefore] = [bought.filter(within(now)), bought.filter(within(before))]
  const changes = categories
    .filter((category) => category.kind === 'expense')
    .map((category) => {
      const own = (one: Purchase) => one.categoryId === category.id
      return driverOf(category, inNow.filter(own), inBefore.filter(own))
    })
  return {
    days: DRIVER_DAYS,
    since: { now: now[0]!.start, before: before[0]!.start },
    changeCents: changes.reduce((sum, one) => sum + one.changeCents, 0),
    drivers: changes
      .filter((one) => Math.abs(one.changeCents) >= LEAST_CHANGE_CENTS)
      .sort((a, b) => Math.abs(b.changeCents) - Math.abs(a.changeCents))
      .slice(0, MOST_LISTED),
  }
}

/** The change as of today; null until the history holds both stretches. */
export async function readSpendingDrivers(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<SpendingDrivers | null> {
  const past = await readSpendingHistory(db, settings, today)
  if (past === null) return null
  const now = latestUsualDays(today, DRIVER_DAYS, past.first)
  const before = latestUsualDays(now[0]?.start ?? past.first, DRIVER_DAYS, past.first)
  if (daysIn(before) < DRIVER_DAYS) return null
  return spendingDriversOf(past.everyday, await listCategories(db), now, before)
}
