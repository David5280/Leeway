// Taking a bill the owner cancelled off the list while watching for it.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { accountMasks } from './accounts.js'
import { deleteBill, getBill } from './bills.js'
import { markCancelled } from './cancelled.js'
import { merchantKey } from './merchantKey.js'
import { recentHistory } from './recurring.js'
import { chargeKeys, patternFinds } from './untrackedRecurring.js'

/**
 * Stops tracking a bill the owner cancelled, and watches the merchants its
 * payments went to. Returns whether there is any to watch: a bill that finds
 * no payment by name leaves nothing to know one by.
 */
export async function cancelBill(db: Db, id: string, today: IsoDate): Promise<boolean> {
  const bill = await getBill(db, id, today)
  const [history, masks] = await Promise.all([recentHistory(db, today), accountMasks(db)])
  const paid = history.filter(
    (charge) => charge.amountCents > 0 && patternFinds(bill, chargeKeys(charge, masks)),
  )
  const keys = [...new Set(paid.map(merchantKey))].filter(Boolean)
  await markCancelled(db, keys, today)
  await deleteBill(db, id)
  return keys.length > 0
}
