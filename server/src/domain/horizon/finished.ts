// The loans and plans that had their last payment lately: their money is free
// again every month, and the plan already counts it, so Home says where it
// goes now while that is news. Pure.

import { addDays, type IsoDate } from '../../lib/dates.js'
import type { Bill } from '../bills.js'

/** How long a last payment is news: long enough that a paycheck has come with more room in it. */
export const NEWS_DAYS = 45

export interface Finished {
  billId: string
  name: string
  /** Free again each month. */
  monthlyCents: number
  /** The day the last payment was due. */
  lastDueOn: IsoDate
}

/** The bills whose last payment was in the past NEWS_DAYS, the latest first. */
export function finishedLately(bills: Bill[], today: IsoDate): Finished[] {
  const since = addDays(today, -NEWS_DAYS)
  return bills
    .flatMap(({ id, name, monthlyCents, lastDueOn, paymentsLeft }): Finished[] =>
      paymentsLeft === 0 && lastDueOn !== null && lastDueOn >= since
        ? [{ billId: id, name, monthlyCents, lastDueOn }]
        : [],
    )
    .sort((a, b) => b.lastDueOn.localeCompare(a.lastDueOn))
}
