// Small facts about accounts that several screens agree on.

import type { Account } from '../api/client'
import { paths } from '../routes'

/** The kinds of account, as the owner picks one for an account kept by hand. */
export const ACCOUNT_TYPES = [
  ['depository', 'Checking or savings'],
  ['credit', 'Credit card'],
  ['loan', 'Loan'],
  ['investment', 'Investment'],
  ['property', 'Property'],
  ['other', 'Other'],
] as const

export type AccountType = (typeof ACCOUNT_TYPES)[number][0]

/** Cards and loans hold money owed, not money owned, so their balances read as debt. */
export function isOwed(account: Pick<Account, 'type'>): boolean {
  return account.type === 'credit' || account.type === 'loan'
}

/**
 * An account's last digits as finance apps show them, "••0388", or null when
 * the bank sent none (an account added by hand never has any).
 */
export function lastFour(account: Pick<Account, 'mask'>): string | null {
  return account.mask ? `••${account.mask}` : null
}

/**
 * What tells two similar accounts apart: the bank and the last four digits,
 * as in "Chase ••0388". Accounts added by hand say so.
 */
export function accountDetail(account: Pick<Account, 'institutionName' | 'mask' | 'manual'>) {
  if (account.manual) return 'Added by hand'
  return [account.institutionName, lastFour(account)].filter(Boolean).join(' ')
}

/** What a list shows under an account's name: accountDetail, and whether it is left out. */
export function accountNote(
  account: Pick<Account, 'institutionName' | 'mask' | 'manual' | 'hidden'>,
): string {
  return [accountDetail(account), account.hidden && 'ignored for budgets']
    .filter(Boolean)
    .join(' · ')
}

/**
 * An account's name with its last four digits, for a list or menu that has
 * room for one line: "Total Checking ••4821", so two accounts of the same
 * name can be told apart.
 */
export function nameWithLastFour(account: Pick<Account, 'name' | 'mask'>): string {
  return [account.name, lastFour(account)].filter(Boolean).join(' ')
}

// Whether an account still shares its balance and counts toward totals: the
// server's own rule, so a screen never adds up an account the server leaves out.
export { isCounted, isShared } from '../../../server/src/domain/accountSharing'

// What a card's balance costs in interest a month: the server's own math, so
// a screen and an assistant always quote the same figure.
export {
  cardInterest,
  cardInterestTotal,
  chargesNoInterest,
  type CardInterest,
  type CardInterestTotal,
} from '../../../server/src/domain/cardInterest'

/** "No longer shared from Chase", for an account its bank stopped sharing. */
export function unsharedLabel(account: Pick<Account, 'institutionName'>): string {
  return `No longer shared from ${account.institutionName ?? 'its bank'}`
}

/** Where every link to an account opens: its own page, with everything Leeway knows about it. */
export function accountDetailPath(id: string): string {
  return paths.account(id)
}

/**
 * The saved pick that still applies: ids of accounts that exist, in the
 * accounts' order. Empty, meaning every account, when none of them do, so a
 * deleted account never leaves the page blank.
 */
export function activePick(picked: string[], accounts: Pick<Account, 'id'>[]): string[] {
  const wanted = new Set(picked)
  return accounts.filter((account) => wanted.has(account.id)).map((account) => account.id)
}

/** A checking or savings account below zero. A card's balance is owed, so it never is. */
export function overdrawn(account: Pick<Account, 'type' | 'balanceCents'>): boolean {
  return account.type === 'depository' && (account.balanceCents ?? 0) < 0
}
