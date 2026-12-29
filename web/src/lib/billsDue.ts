// What is due before payday is bills and card payments side by side
// (the server's billsDue, and the forecast's bill items). A bill has its own
// page; a payment opens the card it is for.

import type { CashFlow } from '../api/client'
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

/** A bill or card payment due before payday, with the card's name for a bill that goes on one. */
export type DueBeforePayday = CashFlow['billsDue'][number] & { cardName?: string }

/** All that is due before payday, soonest first: what leaves checking, and the bills that go on cards. */
export function dueBeforePayday({ billsDue, cardBills }: CashFlow): DueBeforePayday[] {
  return [...billsDue, ...cardBills].sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}
