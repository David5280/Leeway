// The owner's word that a bill was paid, for a payment Leeway cannot see: a
// bill with no match text, or one paid some other way, like a transfer to a
// person. A marked day counts as the bill's latest payment, at its usual
// amount, unless a matched payment is newer.

import type { Db } from '../db/pool.js'
import { AppError, notFound } from '../errors.js'
import type { IsoDate } from '../lib/dates.js'

/** What a bill carries for its latest payment, matched or marked. */
interface Payable {
  amountCents: number
  markedPaidOn: IsoDate | null
  lastPaidDate: IsoDate | null
  lastPaidCents: number | null
}

/** The bill with its marked day as its latest payment, when that is newer than any match. */
export function withMarkedPayment<Row extends Payable>(row: Row): Row {
  const marked = row.markedPaidOn
  if (marked === null || (row.lastPaidDate !== null && row.lastPaidDate >= marked)) return row
  return { ...row, lastPaidDate: marked, lastPaidCents: row.amountCents }
}

/** Records that a bill was paid on `paidOn`, which cannot be after today. */
export async function markBillPaid(
  db: Db,
  id: string,
  paidOn: IsoDate,
  today: IsoDate,
): Promise<void> {
  if (paidOn > today) {
    throw new AppError('invalid_input', 'A bill cannot be marked paid in the future')
  }
  const { rowCount } = await db.query('UPDATE bills SET marked_paid_on = $2 WHERE id = $1', [
    id,
    paidOn,
  ])
  if (!rowCount) throw notFound('Bill')
}
