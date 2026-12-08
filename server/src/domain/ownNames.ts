// The owner's own name, as payment apps write it. A Zelle "From Jane Doe"
// when the owner is Jane Doe is money moving between two of their accounts,
// one Leeway cannot see, so it is a transfer: never income or spending.
//
// The names are the owner's word (settings.yourNames): the name they gave,
// and any other way an app wrote it that they said was them ("This was me",
// ownMoney.ts). Only the whole name counts, never a surname alone, since
// family often share one. Pure.

import { personPayment } from './betweenPeople.js'
import type { AccountMasks } from './safeName.js'
import { safePerson } from './transactionName.js'
import type { Movement } from './transfers.js'

/** A name as compared: case, spacing and punctuation aside ("DAVID  ENGEL." is "david engel"). */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** The owner's names, ready to compare. */
export const ownNameKeys = (names: readonly string[]): ReadonlySet<string> =>
  new Set(names.map(nameKey).filter((key) => key !== ''))

/** The other person a payment between people names, as the app shows it, if any. */
export function counterpartyOf(tx: Movement, masks: AccountMasks): string | null {
  return safePerson(personPayment(tx), masks)?.counterparty ?? null
}

/** Whether a payment between people is to or from the owner's own name. */
export function isOwnPayment(
  tx: Movement,
  keys: ReadonlySet<string>,
  masks: AccountMasks,
): boolean {
  if (keys.size === 0) return false
  const name = counterpartyOf(tx, masks)
  return name !== null && keys.has(nameKey(name))
}
