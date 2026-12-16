// How much of a thing entered by hand is the owner's: all of it, or their
// share of a home or vehicle owned with someone else (a quarter of a house
// owned with family, say). The percent is stored once, on the thing, in
// accounts.owned_percent; a loan tied to it is read at the same percent, so
// net worth and equity count the owner's part of both. yourShare in
// accountSharing.ts is the one way a percent is applied to an amount.

import { z } from 'zod'
import type { Db } from '../db/pool.js'
import { AppError } from '../errors.js'
import type { Account } from './accounts.js'
import { canCarryLoan } from './ownedRules.js'

/**
 * The SQL that reads an account's share, for any query over accounts `a`:
 * the join finds the home or vehicle a loan is tied to, whose percent the
 * loan takes; anything else keeps its own.
 */
export const OWNED_PERCENT_JOIN = 'LEFT JOIN accounts holder ON holder.loan_account_id = a.id'
export const OWNED_PERCENT_COLUMN = 'coalesce(holder.owned_percent, a.owned_percent)'

/** The owner's share of a thing, a whole percent from 1 to 100. */
export const ownedPercentField = z
  .number()
  .int('Use a whole percent')
  .min(1, 'Use a share from 1% to 100%')
  .max(100, 'Use a share from 1% to 100%')

/** Refuses a share below 100% on anything but a home or vehicle; a loan follows its holder. */
export function assertShareFits(
  item: Pick<Account, 'type' | 'subtype'>,
  ownedPercent: number | undefined,
): void {
  if (ownedPercent === undefined || ownedPercent === 100 || canCarryLoan(item)) return
  throw new AppError('invalid_input', 'Only a home or a vehicle can be owned in part')
}

/** Keeps the owner's share of a thing, when the change gives one. */
export async function saveOwnedPercent(
  db: Db,
  id: string,
  ownedPercent: number | undefined,
): Promise<void> {
  if (ownedPercent === undefined) return
  await db.query('UPDATE accounts SET owned_percent = $2 WHERE id = $1', [id, ownedPercent])
}
