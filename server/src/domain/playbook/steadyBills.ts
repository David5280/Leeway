// The bills an ordinary paycheck pays (steady.ts). One paid from cash has a
// share of its own. One charged to a card is spent from its category's
// budget, as any purchase is; with no budget there nothing else in the plan
// would count it, though the card is paid for it all the same, so its share
// joins everyday spending.

import type { Db } from '../../db/pool.js'
import type { Account } from '../accounts.js'
import { listAccounts } from '../accounts.js'
import { listBills, type Bill } from '../bills.js'
import { billsFromCash, billsOnCards } from '../cardBills.js'
import { listCategories, type Category } from '../categories.js'
import type { IsoDate } from '../../lib/dates.js'
import { isFlexible } from './closeOut.js'

export interface SteadyBills {
  /** Every tracked bill paid from cash, due this pay period or not. */
  fromCash: Bill[]
  /** Those charged to a card that no budget holds. */
  onCards: Bill[]
}

/** The tracked bills as an ordinary paycheck pays them. Pure. */
export function steadyBillsOf(
  bills: Bill[],
  accounts: Pick<Account, 'id' | 'kind'>[],
  categories: Category[],
): SteadyBills {
  const budgeted = new Set(categories.filter(isFlexible).map((category) => category.id))
  return {
    fromCash: billsFromCash(bills, accounts),
    onCards: billsOnCards(bills, accounts).filter(
      ({ categoryId }) => categoryId === null || !budgeted.has(categoryId),
    ),
  }
}

/** The same, read as of today. Hidden accounts count, since a hidden card still charges. */
export async function readSteadyBills(db: Db, today: IsoDate): Promise<SteadyBills> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const bills = await listBills(db, today)
  const accounts = await listAccounts(db)
  return steadyBillsOf(bills, accounts, await listCategories(db))
}
