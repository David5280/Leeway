// What a tax refund like the last one does to the debt, and what filing early
// is worth: the months ahead (ahead.ts) with it landing when the last one did,
// beside the same months with it landing as soon as it could. Pure.

import type { IsoDate } from '../../lib/dates.js'
import { monthsUntil } from '../savings/debtFreeBy.js'
import type { NextRefund } from '../tax/lastRefund.js'
import { CARDS, lookAhead } from './ahead.js'
import type { MonthsAhead } from './changedMonth.js'

export interface RefundEarly extends NextRefund {
  /** Interest until the debt is gone when it lands as late as the last one, and when it lands soon. */
  lateInterestCents: number
  soonInterestCents: number
  savesCents: number
  /** Months until the debt is gone without a refund, and with one that lands soon. */
  months: number
  monthsWith: number
}

/** Null with nothing owed, or no end to it in sight. */
export function refundEarly(
  { facts, choice }: Pick<MonthsAhead, 'facts' | 'choice'>,
  last: NextRefund,
  today: IsoDate,
): RefundEarly | null {
  const landingOn = (day: IsoDate) => {
    const arrival = { amountCents: last.refundCents, inMonths: monthsUntil(today, day) }
    return lookAhead({ ...facts, arrivals: [arrival] }, choice)
  }
  const late = landingOn(last.usualOn)
  const soon = landingOn(last.soonOn)
  const months = lookAhead(facts, choice).doneIn[CARDS]
  const monthsWith = soon.doneIn[CARDS]
  if (!months || !monthsWith) return null
  return {
    ...last,
    ...{ lateInterestCents: late.interestCents, soonInterestCents: soon.interestCents },
    ...{ savesCents: late.interestCents - soon.interestCents, months, monthsWith },
  }
}
