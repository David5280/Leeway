// Money on its way out of an account that has already landed in another of the
// owner's: a card payment the card shows as paid while checking still lists it
// as pending. For that day or two both balances hold it, so adding them up
// would count it twice. Net worth, and what it is made of, leave it out of the
// account it is leaving. That account's own page keeps the bank's balance.
//
// Counted only when the bank shows the money is spoken for: the balance has to
// stand above what is available by at least that much, since some banks take a
// pending payment out of the balance at once.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { listAccounts, type Account } from './accounts.js'
import { loadTransferPairs } from './transferPairs.js'

interface PendingOut {
  id: string
  accountId: string
  date: IsoDate
  amountCents: number
  /** What the bank holds back of the balance. */
  heldCents: number
}

/** What is leaving each account that holds any, by account id. */
export type MoneyLeaving = ReadonlyMap<string, number>

export async function readMoneyLeaving(db: Db, today: IsoDate): Promise<MoneyLeaving> {
  const { rows } = await db.query<PendingOut>(
    `SELECT t.id, t.account_id AS "accountId", t.date, t.amount_cents AS "amountCents",
       a.balance_cents - a.available_cents AS "heldCents"
     FROM transactions t JOIN accounts a ON a.id = t.account_id
     WHERE t.pending AND t.amount_cents > 0 AND t.date <= $1
       AND a.type = 'depository' AND a.available_cents < a.balance_cents
     ORDER BY t.date`,
    [today],
  )
  const [oldest] = rows
  const leaving = new Map<string, number>()
  // Most days nothing is pending, and there is no pair to look for.
  if (!oldest) return leaving
  const pairs = await loadTransferPairs(db, oldest.date, today)
  for (const { id, accountId, amountCents, heldCents } of rows) {
    const landed = pairs.get(id)
    if (!landed || landed.pending) continue
    const cents = (leaving.get(accountId) ?? 0) + amountCents
    if (cents <= heldCents) leaving.set(accountId, cents)
  }
  return leaving
}

/** An account with what is leaving it, for adding accounts up. */
export type AccountToAdd = Account & {
  /** Money its balance still holds that has already landed in another account; 0 for most. */
  leavingCents: number
}

export async function listAccountsToAdd(
  db: Db,
  today: IsoDate,
  includeHidden: boolean,
): Promise<AccountToAdd[]> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const accounts = await listAccounts(db, includeHidden)
  const leaving = await readMoneyLeaving(db, today)
  return accounts.map((one) => ({ ...one, leavingCents: leaving.get(one.id) ?? 0 }))
}
