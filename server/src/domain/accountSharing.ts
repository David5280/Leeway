// Whether an account's balance counts, and how much of it, shared by the
// server and the web app (web/src/lib/accounts.ts re-exports these), so a
// screen never adds up an account the server leaves out. Imports nothing, so
// the web can bundle it.

/** The parts of an account that decide whether it counts. */
export interface SharingFacts {
  hidden: boolean
  /** When the bank stopped sharing the account (see unshared.ts), or null while it does. */
  unsharedAt: string | Date | null
}

/**
 * Whether the bank still shares the account, so its balance is current.
 * An account added by hand always counts as shared.
 */
export const isShared = (account: Pick<SharingFacts, 'unsharedAt'>): boolean =>
  account.unsharedAt === null

/** Whether the account's balance counts toward totals: shown, and still shared. */
export const isCounted = (account: SharingFacts): boolean => !account.hidden && isShared(account)

/**
 * The owner's part of a balance: all of it, or their share of a home or
 * vehicle owned with someone else and of the loan tied to it. The one way a
 * share is applied, so net worth, equity and every total agree to the cent.
 */
export const yourShare = (cents: number, ownedPercent: number): number =>
  ownedPercent === 100 ? cents : Math.round((cents * ownedPercent) / 100)
