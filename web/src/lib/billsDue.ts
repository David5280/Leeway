// What is due before payday is bills and card payments side by side
// (the server's billsDue, and the forecast's bill items). A bill has its own
// page; a payment opens the card it is for.

import { accountDetailPath } from './accounts'
import { billPath } from './calendar'

/** A bill's due date, or a card's or loan's payment (accountId set, no bill). */
interface DueItem {
  billId: string | null
  accountId?: string
}

/**
 * What a list of due items is, in words, so a total that counts card
 * payments never reads as bills alone: "bills", "card payments", or both.
 */
export function dueWords(items: DueItem[]): string {
  const cards = items.some((item) => item.accountId)
  if (!cards) return 'bills'
  return items.every((item) => item.accountId) ? 'card payments' : 'bills and card payments'
}

/** Where a due item opens: the card a payment is for, or else its bill. */
export function duePath(item: DueItem): string {
  return item.accountId ? accountDetailPath(item.accountId) : billPath(item.billId ?? '')
}

/** A key unique among due items: two cards can be due the same day, and neither has a bill. */
export function dueKey(item: DueItem & { dueDate: string }): string {
  return `${item.accountId ?? item.billId}-${item.dueDate}`
}
