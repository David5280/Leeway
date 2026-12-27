// Bills usually paid on another day than the one they are due here. Often the
// due date is the wrong one: it was typed from memory, or taken from a payment
// that came late. It decides which paycheck holds the money, so it is worth a look.

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { matchedBills, matchedPayments } from './paidToBills.js'
import { usuallyOff } from './usualDay.js'

/** Far enough back for the payments of a bill that comes every three months. */
const LOOKBACK_DAYS = 400

export interface BillDay {
  billId: string
  /** Days from the due date to the day it is usually paid, below 0 for before it. */
  daysOff: number
}

/** The bills whose latest payments came on one day, and not the day they are due. */
export async function readBillDays(db: Db, today: IsoDate): Promise<BillDay[]> {
  const bills = await matchedBills(db)
  if (bills.length === 0) return []
  const range = { start: addDays(today, -LOOKBACK_DAYS), end: addDays(today, 1) }
  const payments = await matchedPayments(db, [range], false)
  return bills.flatMap(({ id: billId, anchorDate, cadence }) => {
    const days = new Set(payments.filter((one) => one.billId === billId).map((one) => one.date))
    const daysOff = usuallyOff([...days], anchorDate, cadence)
    return daysOff === null ? [] : [{ billId, daysOff }]
  })
}
