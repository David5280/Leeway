// Bills charged to a credit card. Their money leaves checking only when the
// card is paid, and the card's payment is already counted (its minimum due),
// so counting the bill as well would take the same money twice. Anything
// that plans cash out of checking (safe to spend, the six weeks ahead, the
// paycheck plan) asks this module which bills to count.

import { listAccounts, type Account } from './accounts.js'
import type { Db } from '../db/pool.js'

/** Bills paid from cash: every bill except those last paid with a credit card. */
export function billsFromCash<B extends { accountId: string | null }>(
  bills: B[],
  accounts: Pick<Account, 'id' | 'kind'>[],
): B[] {
  const cards = new Set(
    accounts.filter((account) => account.kind === 'credit_card').map((account) => account.id),
  )
  return bills.filter((bill) => bill.accountId === null || !cards.has(bill.accountId))
}

/** The same, reading the accounts. Hidden ones count, since a hidden card still charges. */
export async function readBillsFromCash<B extends { accountId: string | null }>(
  db: Db,
  bills: B[],
): Promise<B[]> {
  return billsFromCash(bills, await listAccounts(db))
}
