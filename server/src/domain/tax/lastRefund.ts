// The last tax refund, and when one like it could come in the next filing
// season. A refund that came in April could most often have come in February:
// the IRS opens returns in late January, employers owe a W-2 by the end of it,
// and most refunds sent straight to a bank land within 21 days of filing.

import type { Db } from '../../db/pool.js'
import { addDays, addMonths, dateParts, makeDate, maxDate, type IsoDate } from '../../lib/dates.js'
import { rangeParams, WHOLE_IN_RANGES_SQL } from '../categoryTotals.js'
import { readOutsideMoney } from '../outsideMoney.js'
import { incomeLine } from './incomeLine.js'

export interface LastRefund {
  refundCents: number
  /** The day it landed. */
  cameOn: IsoDate
  /** The same day in the filing season ahead. */
  usualOn: IsoDate
  /** About when one filed early would land. */
  soonOn: IsoDate
}

/** A large sum from outside in the year being filed, taxed if it came out of a retirement account. */
export interface MayBeTaxed {
  amountCents: number
  cameOn: IsoDate
}

export interface NextRefund extends LastRefund {
  /** Null with none that large. */
  mayBeTaxed: MayBeTaxed | null
}

/** Less than this back is not worth planning around. */
const LEAST_REFUND_CENTS = 20_000
/** From here up, tax on a sum could eat most refunds. */
const LARGE_SUM_CENTS = 500_000
/** The month the next season's papers are close enough to act on. */
const SEASON_FROM_MONTH = 12
/** How long most refunds take once a return is filed online. */
const REFUND_DAYS = 21

/** The year whose filing season is on, or about to be. */
function seasonOf(today: IsoDate): number {
  const { year, month } = dateParts(today)
  return month >= SEASON_FROM_MONTH ? year + 1 : year
}

/** When one like it could land this season; null once filing now gains nothing. Pure. */
export function refundAhead(
  last: Pick<LastRefund, 'refundCents' | 'cameOn'>,
  today: IsoDate,
): LastRefund | null {
  const season = seasonOf(today)
  const usualOn = addMonths(last.cameOn, 12 * (season - dateParts(last.cameOn).year))
  // The first day every W-2 should be in hand.
  const fileOn = maxDate(makeDate(season, 2, 1), today)
  const soonOn = addDays(fileOn, REFUND_DAYS)
  return soonOn < usualOn ? { ...last, usualOn, soonOn } : null
}

/** The largest sum that came in from outside in a year; its source is the owner's to say. */
async function readMayBeTaxed(db: Db, year: number): Promise<MayBeTaxed | null> {
  const inYear = { start: makeDate(year, 1, 1), end: makeDate(year, 12, 31) }
  const [biggest] = (await readOutsideMoney(db, inYear)).biggest
  if (!biggest || biggest.amountCents > -LARGE_SUM_CENTS) return null
  return { amountCents: -biggest.amountCents, cameOn: biggest.date }
}

/** The biggest refund of the last season; null without one, or once one has come this season. */
export async function readNextRefund(db: Db, today: IsoDate): Promise<NextRefund | null> {
  const season = seasonOf(today)
  const refunds = await refundsSince(db, makeDate(season - 1, 1, 1), today)
  const [biggest] = refunds
  if (!biggest || refunds.some(({ date }) => dateParts(date).year === season)) return null
  const last = { refundCents: -biggest.amountCents, cameOn: biggest.date }
  const ahead = refundAhead(last, today)
  return ahead && { ...ahead, mayBeTaxed: await readMayBeTaxed(db, season - 1) }
}

interface MoneyIn {
  date: IsoDate
  name: string
  merchantName: string | null
  bankCategory: string | null
  amountCents: number
}

/** The tax refunds since a day, the biggest first. */
async function refundsSince(db: Db, start: IsoDate, today: IsoDate): Promise<MoneyIn[]> {
  const { rows } = await db.query<MoneyIn>(
    `SELECT t.date, t.name, t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       coalesce(t.provider_category_detailed, t.provider_category_primary) AS "bankCategory"
     ${WHOLE_IN_RANGES_SQL} AND t.amount_cents <= -${LEAST_REFUND_CENTS}
       AND (c.kind = 'income' OR t.provider_category_detailed = 'INCOME_TAX_REFUND')
     ORDER BY t.amount_cents, t.date`,
    rangeParams([{ start, end: addDays(today, 1) }], false),
  )
  return rows.filter((row) => incomeLine({ ...row, person: null }) === 'tax_refund')
}
