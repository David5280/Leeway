// Whether a charge is one of the owner's tracked bills, so what looks at
// purchases leaves it out: a loan or a rent is big, but it is owed whatever
// the season, and it is no surprise.

import type { Bill } from './bills.js'
import type { StoredTransaction } from './recurring.js'
import type { AccountMasks } from './safeName.js'
import { chargeKeys, patternFinds } from './untrackedRecurring.js'

/**
 * A charge a bill's pattern finds is the bill only within this many times its
 * amount, either way: a price that moved is, and a full cart at the club whose
 * yearly membership is tracked is not.
 */
const BILL_TIMES = 2

export function paysBill(charge: StoredTransaction, bills: Bill[], masks: AccountMasks): boolean {
  const keys = chargeKeys(charge, masks)
  const { amountCents, categoryId } = charge
  return bills.some((bill) => {
    if (!bill.matchPattern) {
      return (
        categoryId !== null && bill.categoryId === categoryId && bill.amountCents === amountCents
      )
    }
    const alike =
      amountCents <= bill.amountCents * BILL_TIMES && amountCents * BILL_TIMES >= bill.amountCents
    return alike && patternFinds(bill, keys)
  })
}
