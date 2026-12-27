// The big things a year paid for: every single purchase or fee past a size,
// bills aside. Each one feels like an exception, so no budget holds it, yet
// some big thing comes most months. Side by side they show what to leave room
// for.

import type { Db } from '../db/pool.js'
import { addDays, daysBetween, makeDate, maxDate, minDate, type IsoDate } from '../lib/dates.js'
import { perMonth } from '../lib/periods.js'
import { accountMasks } from './accounts.js'
import { listEveryBill } from './bills.js'
import { merchantKey } from './merchantKey.js'
import { neutralLabel } from './modelLabels.js'
import { firstTransactionDay } from './monthlyTotals.js'
import { paysBill } from './paysBill.js'
import { shopsIn } from './peopleContext.js'
import { historyBetween, type StoredTransaction } from './recurring.js'
import { NOT_BOUGHT } from './spendingDrivers.js'
import { merchantDisplayName } from './transactionName.js'
import { ONE_OFF_LEAST_CENTS } from './usualSpending.js'

/** A purchase given back whole within this many days was never kept. */
const GIVEN_BACK_DAYS = 90

/** Fewer days than this say nothing about a usual month of them. */
const LEAST_DAYS = 60

export interface BigThing {
  id: string
  accountId: string
  name: string
  date: IsoDate
  amountCents: number
  /** Set when the name could be anyone's: what a model is shown instead (modelLabels.ts). */
  modelLabel?: string
}

export interface BigThings {
  /** The size that makes one big. */
  leastCents: number
  totalCents: number
  /** What they average over the days of the year held; null while those are few. */
  aMonthCents: number | null
  /** In the order they came. */
  things: BigThing[]
}

/** The purchases less those given back whole, each refund taking the latest one it fits. Pure. */
export function keptOf(history: StoredTransaction[]): StoredTransaction[] {
  const back = new Set<StoredTransaction>()
  for (const refund of history.filter((one) => one.amountCents < 0)) {
    const returned = history.findLast(
      (one) =>
        !back.has(one) &&
        one.amountCents === -refund.amountCents &&
        merchantKey(one) === merchantKey(refund) &&
        one.date <= refund.date &&
        daysBetween(one.date, refund.date) <= GIVEN_BACK_DAYS,
    )
    if (returned) back.add(returned)
  }
  return history.filter((one) => one.amountCents > 0 && !back.has(one))
}

/** The big charges among `history` dated up to `end` that were kept and pay no tracked bill. */
async function bigIn(db: Db, history: StoredTransaction[], end: IsoDate, today: IsoDate) {
  const bills = await listEveryBill(db, today)
  const masks = await accountMasks(db)
  return keptOf(history).filter(
    (one) =>
      one.date <= end &&
      one.amountCents >= ONE_OFF_LEAST_CENTS &&
      !NOT_BOUGHT.has(one.providerCategoryPrimary ?? '') &&
      !paysBill(one, bills, masks),
  )
}

/** The history from `start` past `end`, for what came back after it. */
const historyFor = (db: Db, start: IsoDate, end: IsoDate, today: IsoDate) =>
  historyBetween(db, start, minDate(addDays(end, GIVEN_BACK_DAYS), today))

/** The big charges from `start` through `end`, in the order they came. */
export const bigThingsBetween = async (db: Db, start: IsoDate, end: IsoDate, today: IsoDate) =>
  bigIn(db, await historyFor(db, start, end, today), end, today)

/** The big things of a calendar year, up to today when it is still running. */
export async function readBigThings(db: Db, year: number, today: IsoDate): Promise<BigThings> {
  const start = makeDate(year, 1, 1)
  const end = minDate(makeDate(year, 12, 31), today)
  const history = await historyFor(db, start, end, today)
  const masks = await accountMasks(db)
  const shops = shopsIn(history)
  const things = (await bigIn(db, history, end, today)).map((one): BigThing => {
    const modelLabel = neutralLabel(one, shops)?.label
    const { id, date, amountCents } = one
    const name = merchantDisplayName(one, { masks })
    // Every stored transaction has an account; only detection's input type leaves it optional.
    const accountId = one.accountId!
    return { id, accountId, name, date, amountCents, ...(modelLabel && { modelLabel }) }
  })
  const totalCents = things.reduce((sum, one) => sum + one.amountCents, 0)
  const first = (await firstTransactionDay(db)) ?? end
  const days = daysBetween(maxDate(start, first), end) + 1
  const aMonthCents = days < LEAST_DAYS ? null : perMonth(totalCents, days)
  return { leastCents: ONE_OFF_LEAST_CENTS, totalCents, aMonthCents, things }
}
