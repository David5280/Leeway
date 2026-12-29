// What was out of the ordinary lately: what the holidays cost over a usual
// stretch as long (holidays.ts), and the one-off purchases. Both are left out
// of every typical month (usualSpending.ts); here they are shown. A tracked
// bill is neither, however new or big it is.

import type { Db } from '../db/pool.js'
import { addDays, dateParts, daysBetween, type IsoDate } from '../lib/dates.js'
import { listEveryBill } from './bills.js'
import { readHolidays, type HolidaySpending } from './holidays.js'
import { notBought } from './notBought.js'
import { paysBill } from './paysBill.js'
import type { Settings } from './settings.js'
import { readSpendingHistory } from './spendingHistory.js'
import { merchantDisplayName } from './transactionName.js'
import { holidaysOf, type Season } from './usualSpending.js'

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
/** One-offs listed at most, from this many days. */
const MOST_LISTED = 4
const ONE_OFF_SHOWN_DAYS = 60

/** The holidays under way, or the last ones while they are still news; null otherwise. */
export function holidaysToReview(today: IsoDate): Season | null {
  const { year } = dateParts(today)
  const latest = [holidaysOf(year), holidaysOf(year - 1)].find((one) => one.start <= today)!
  return daysBetween(latest.end, today) <= HOLIDAYS_SHOWN_DAYS ? latest : null
}

/** What was out of the ordinary lately, as of today. */
export async function readUnusualSpending(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<UnusualSpending> {
  const past = await readSpendingHistory(db, settings, today)
  if (past === null) return { holidays: null, oneOffs: [] }
  const { masks } = past
  const tracked = await listEveryBill(db, today)
  const since = addDays(today, -ONE_OFF_SHOWN_DAYS)
  const oneOffs = past.oneOffs
    .filter((one) => one.date >= since && !notBought(one) && !paysBill(one, tracked, masks))
    .reverse()
    .slice(0, MOST_LISTED)
    .map((one) => ({
      name: merchantDisplayName(one, { masks }),
      date: one.date,
      amountCents: one.amountCents,
      categoryId: one.categoryId,
    }))
  const season = holidaysToReview(today)
  const holidays = season && (await readHolidays(db, settings, season, today))
  return { holidays, oneOffs }
}
