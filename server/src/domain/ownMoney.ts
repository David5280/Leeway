// "This was me": the owner saying a payment between people was to or from
// themselves, so it moved their own money. The name the app wrote joins the
// owner's names (settings.yourNames, ownNames.ts), which every payment to or
// from that name is then read against: one list, the one record of it, that
// the owner can also edit in Settings. Only the owner can say a name is
// theirs, since family often share one, so Leeway never guesses.

import type { Db } from '../db/pool.js'
import { AppError, notFound } from '../errors.js'
import { accountMasks } from './accounts.js'
import { recategorize } from './categorize.js'
import { counterpartyOf, nameKey } from './ownNames.js'
import { getSettings, mergeSettings, saveSettings, YOUR_NAMES_MAX } from './settings.js'
import type { Movement } from './transfers.js'

/** What filing a payment as the owner's own money did. */
export interface OwnMoneyFiled {
  /** The owner's names, with the one this payment shows. */
  yourNames: string[]
  /** How many transactions changed category. */
  recategorized: number
}

/** The name a stored payment between people shows for the other side, if any. */
async function namedIn(db: Db, transactionId: string): Promise<string | null> {
  const { rows } = await db.query<Movement>(
    `SELECT t.name, t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       t.provider_category_primary AS "providerCategoryPrimary",
       t.provider_category_detailed AS "providerCategoryDetailed",
       a.type AS "accountType"
     FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.id = $1`,
    [transactionId],
  )
  if (!rows[0]) throw notFound('Transaction')
  // The name as the app shows it, which never holds an account number.
  return counterpartyOf(rows[0], await accountMasks(db))
}

/**
 * Adds the name a payment shows to the owner's names, so it and every other
 * payment to or from that name file as their own money. Run in a database
 * transaction, since it saves settings and files transactions again.
 */
export async function fileAsOwnMoney(db: Db, transactionId: string): Promise<OwnMoneyFiled> {
  const name = await namedIn(db, transactionId)
  if (!name) {
    throw new AppError('invalid_input', 'Only a payment to or from a named person can be yours')
  }
  const settings = await getSettings(db)
  const known = settings.yourNames.some((own) => nameKey(own) === nameKey(name))
  const yourNames = known ? settings.yourNames : [...settings.yourNames, name]
  if (yourNames.length > YOUR_NAMES_MAX) {
    throw new AppError('conflict', 'Remove a name in Settings first: ten is the most kept')
  }
  await saveSettings(db, mergeSettings(settings, { yourNames }))
  return { yourNames, recategorized: await recategorize(db) }
}
