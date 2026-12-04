// Picking the words that match a bill's payments: which word of the bill's
// name to look for, and the recent payments' names worth offering.

/** How many recent names the field offers at most. */
export const MAX_SUGGESTIONS = 4

/**
 * The word of a bill's name to search recent payments for: its first word
 * of three letters or more, like "hyundai" in "Hyundai Motor Finance", or
 * null when it has none, like "AT&T", so no search runs.
 */
export function searchWord(billName: string): string | null {
  const words = billName.toLowerCase().match(/[a-z]{3,}/g)
  return words?.[0] ?? null
}

/**
 * The names of payments, newest first, as the bill's matching reads them,
 * each once: lower case, spaces tidied.
 */
export function matchSuggestions(payments: readonly { displayName: string }[]): string[] {
  const names = payments.map((payment) =>
    payment.displayName.toLowerCase().replace(/\s+/g, ' ').trim(),
  )
  return [...new Set(names)].filter(Boolean).slice(0, MAX_SUGGESTIONS)
}
