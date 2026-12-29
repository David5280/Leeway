// The last tax refund, and when one like it could come in the next filing
// season. A refund that came in April could most often have come in February:
// the IRS opens returns in late January, employers owe a W-2 by the end of it,
// and most refunds sent straight to a bank land within 21 days of filing.

import type { Db } from '../../db/pool.js'
import { addDays, addMonths, dateParts, makeDate, maxDate, type IsoDate } from '../../lib/dates.js'
import { rangeParams, WHOLE_IN_RANGES_SQL } from '../categoryTotals.js'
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

/** Less than this back is not worth planning around. */
const LEAST_REFUND_CENTS = 20_000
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

/** The biggest refund of the last season; null without one, or once one has come this season. */
export async function readLastRefund(db: Db, today: IsoDate): Promise<LastRefund | null> {
  const season = seasonOf(today)
  const range = { start: makeDate(season - 1, 1, 1), end: addDays(today, 1) }
  const { rows } = await db.query<{
    date: IsoDate
    name: string
    merchantName: string | null
    bankCategory: string | null
    amountCents: number
  }>(
    `SELECT t.date, t.name, t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       coalesce(t.provider_category_detailed, t.provider_category_primary) AS "bankCategory"
     ${WHOLE_IN_RANGES_SQL} AND t.amount_cents <= -${LEAST_REFUND_CENTS}
       AND (c.kind = 'income' OR t.provider_category_detailed = 'INCOME_TAX_REFUND')
     ORDER BY t.amount_cents, t.date`,
    rangeParams([range], false),
  )
  const refunds = rows.filter((row) => incomeLine({ ...row, person: null }) === 'tax_refund')
  if (refunds.some(({ date }) => dateParts(date).year === season)) return null
  const [biggest] = refunds
  return (
    (biggest && refundAhead({ refundCents: -biggest.amountCents, cameOn: biggest.date }, today)) ||
    null
  )
}
