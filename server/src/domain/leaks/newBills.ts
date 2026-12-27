// A bill charged for the first time: money out the bank itself files as a
// bill (a utility, insurance, a loan) from a merchant never seen before, that
// no bill tracks yet. Three charges are needed before one reads as repeating
// (recurring.ts), and until then nothing plans for the next, so it is told on
// the first. Pure.

import { addDays, daysBetween, type IsoDate } from '../../lib/dates.js'
import type { Bill } from '../bills.js'
import { merchantKey } from '../merchantKey.js'
import { billByBankCode, type PastTransaction } from '../recurringSeries.js'
import type { StoredTransaction } from '../recurring.js'
import type { AccountMasks } from '../safeName.js'
import { chargeKeys, patternFinds } from '../untrackedRecurring.js'

/** How many days a first charge is news. */
export const NEW_BILL_DAYS = 30

/** History needed before a charge to say its merchant is new, so a bank just linked lists none. */
const KNOWN_DAYS = 90

/** Whether a tracked bill already finds a charge: by its pattern, or its category and amount. */
function tracks(bill: Bill, charge: StoredTransaction, masks: AccountMasks): boolean {
  if (bill.matchPattern) return patternFinds(bill, chargeKeys(charge, masks))
  return (
    bill.categoryId !== null &&
    bill.categoryId === charge.categoryId &&
    bill.amountCents === charge.amountCents
  )
}

/** The first charge from each merchant in a history that runs oldest first. */
function firstCharges<T extends PastTransaction>(history: T[]): T[] {
  const first = new Map<string, T>()
  for (const charge of history) {
    const key = merchantKey(charge)
    if (charge.amountCents > 0 && key && !first.has(key)) first.set(key, charge)
  }
  return [...first.values()]
}

/** The first charges of the last NEW_BILL_DAYS that look like bills nothing tracks, oldest first. */
export function findNewBills(
  history: StoredTransaction[],
  bills: Bill[],
  masks: AccountMasks,
  today: IsoDate,
): StoredTransaction[] {
  const oldest = history[0]
  if (!oldest) return []
  return firstCharges(history).filter(
    (charge) =>
      charge.date > addDays(today, -NEW_BILL_DAYS) &&
      daysBetween(oldest.date, charge.date) >= KNOWN_DAYS &&
      billByBankCode([charge]) &&
      !bills.some((bill) => tracks(bill, charge, masks)),
  )
}
