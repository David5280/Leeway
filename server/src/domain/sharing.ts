// Whether a login shares the details Plaid only reads when the owner agreed:
// a card's due dates and rates (Liabilities) or what investments hold
// (Investments). A login linked before Leeway read them has to be reconnected
// once to share them; if the bank still says no after that, it is not asked
// about again, so the owner is never sent round in a circle.

/**
 * Where a login stands: null until asked, "shared", "none" when it has
 * nothing of the kind, "needs_consent" while the owner has to reconnect,
 * "asked" once they reconnected, and "unavailable" when the bank still says
 * no after that (042_liabilities.sql, 044_investments.sql).
 */
export type SharingStatus = 'shared' | 'none' | 'needs_consent' | 'asked' | 'unavailable'

/** The bank's answer when asked for those details. */
export interface SharingAnswer {
  status: 'shared' | 'none' | 'needs_consent'
}

/**
 * The status after the bank's answer. A login the owner already reconnected
 * that still says no is "unavailable": asking again would only send them
 * round in a circle.
 */
export function statusAfter(answer: SharingAnswer, current: SharingStatus | null): SharingStatus {
  if (answer.status !== 'needs_consent') return answer.status
  return current === 'asked' || current === 'unavailable' ? 'unavailable' : 'needs_consent'
}
