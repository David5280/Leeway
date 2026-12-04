// Picking the words that match a bill's payments: which word of the bill's
// name to look for, and the recent payments' names worth offering. A bill
// made here finds its payments in the bank's own text (merchant and
// description, reduced by textKey), so every name offered is one that text
// holds, and so matches the payment it came from.

import type { Transaction } from '../../api/client'
import { bankTextKey, merchantKey, textKey } from '../../../../server/src/domain/merchantKey'

/** How many recent names the field offers at most. */
export const MAX_SUGGESTIONS = 4

/** Words too common in a bill's name to find its payments by: "Car payment" would find card payments. */
const TOO_COMMON = new Set([
  'the',
  'and',
  'for',
  'bill',
  'payment',
  'loan',
  'car',
  'card',
  'auto',
  'monthly',
  'rent',
])

/**
 * The word of a bill's name to search recent payments for: its first word
 * of three letters or more that is not too common, like "hyundai" in
 * "Hyundai Motor Finance" or "home" in "The Home Depot", or null when it
 * has none, like "AT&T", so no search runs.
 */
export function searchWord(billName: string): string | null {
  const words = textKey(billName).split(' ')
  return words.find((word) => word.length >= 3 && !TOO_COMMON.has(word)) ?? null
}

/**
 * The name to offer for one payment, in the bill's matching terms: its shown
 * name where the bank's text holds it, else the merchant's own key, which
 * it always holds. Null for a transfer or a payment to a person, which no
 * bill is.
 */
function suggestionFor(payment: Transaction): string | null {
  if (payment.transfer || payment.person) return null
  const shown = textKey(payment.displayName)
  if (shown && bankTextKey(payment).includes(shown)) return shown
  return merchantKey(payment) || null
}

/**
 * The names to offer, newest first, each once, from payments whose bank text
 * holds `word`: a search also finds a payment by its note, which no bill reads.
 */
export function matchSuggestions(payments: readonly Transaction[], word: string): string[] {
  const names = payments
    .filter((payment) => bankTextKey(payment).includes(word))
    .map(suggestionFor)
    .filter((name): name is string => Boolean(name))
  return [...new Set(names)].slice(0, MAX_SUGGESTIONS)
}

/** Whether what is typed is this name, as the matching reads both. */
export const isPicked = (typed: string, name: string) => textKey(typed) === name
