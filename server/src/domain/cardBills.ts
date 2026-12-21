// Bills charged to a credit card. Their money leaves checking only when the
// card is paid, and the card's payment is already counted (its minimum due),
// so counting the bill as well would take the same money twice. Anything
// that plans cash out of checking (safe to spend, the six weeks ahead, the
// paycheck plan) asks this module which bills to count, and the weeks ahead
// asks which ride on a card, to show them under it.

import { listAccounts, type Account } from './accounts.js'
import type { Db } from '../db/pool.js'

/** The ids of the credit cards among the accounts. */
function cardIds(accounts: Pick<Account, 'id' | 'kind'>[]): Set<string> {
  return new Set(
    accounts.filter((account) => account.kind === 'credit_card').map((account) => account.id),
  )
}

/** Bills paid from cash: every bill except those last paid with a credit card. */
export function billsFromCash<B extends { accountId: string | null }>(
  bills: B[],
  accounts: Pick<Account, 'id' | 'kind'>[],
): B[] {
  const cards = cardIds(accounts)
  return bills.filter((bill) => bill.accountId === null || !cards.has(bill.accountId))
}

/** The rest: bills last paid with a credit card, each with the card it rides on. */
export function billsOnCards<B extends { accountId: string | null }>(
  bills: B[],
  accounts: Pick<Account, 'id' | 'kind'>[],
): (B & { accountId: string })[] {
  const cards = cardIds(accounts)
  return bills.filter(
    (bill): bill is B & { accountId: string } =>
      bill.accountId !== null && cards.has(bill.accountId),
  )
}

/** The same, reading the accounts. Hidden ones count, since a hidden card still charges. */
export async function readBillsFromCash<B extends { accountId: string | null }>(
  db: Db,
  bills: B[],
): Promise<B[]> {
  return billsFromCash(bills, await listAccounts(db))
}
