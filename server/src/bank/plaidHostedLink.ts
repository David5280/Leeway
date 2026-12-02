// Reading how a sign-in on Plaid's hosted page went (/link/token/get).
//
// The hosted page runs in a browser of its own, so no window in the app hands
// back a token: Leeway asks Plaid instead. Plaid names the linked bank under
// `results.item_add_results`, or under the older `on_success` for accounts set
// up before it, and a closed page under `exit` or the older `on_exit`.

import type { HostedLink, HostedLinkResult } from './provider.js'

interface PlaidInstitution {
  name?: string | null
  institution_id?: string | null
}

interface PlaidPickedAccount {
  name?: string | null
  mask?: string | null
}

/** One bank linked in the session, as `results.item_add_results` lists it. */
interface PlaidItemAdd {
  public_token?: string | null
  institution?: PlaidInstitution | null
  accounts?: PlaidPickedAccount[] | null
}

/** One time the hosted page was opened. Any field may be missing while it is open. */
export interface PlaidLinkSession {
  started_at?: string | null
  finished_at?: string | null
  results?: { item_add_results?: PlaidItemAdd[] | null } | null
  on_success?: {
    public_token?: string | null
    metadata?: {
      institution?: PlaidInstitution | null
      accounts?: PlaidPickedAccount[] | null
    } | null
  } | null
  exit?: unknown
  on_exit?: unknown
}

/** Plaid's answer to /link/token/get: every time the page was opened, for six hours after. */
export interface LinkTokenGet {
  link_sessions?: PlaidLinkSession[] | null
}

/**
 * Where a hosted page's sign-in stands. A session that finished wins, even
 * when the owner opened the page again afterwards: first one that linked a
 * bank, then one that ended without an exit, which is a repaired login (it
 * needs no new token). Otherwise the newest session decides.
 */
export function toHostedLinkResult(sessions: PlaidLinkSession[]): HostedLinkResult {
  const newestFirst = [...sessions].sort((a, b) => startOf(b) - startOf(a))
  for (const session of newestFirst) {
    const link = linkedIn(session)
    if (link) return { status: 'finished', link }
  }
  if (newestFirst.some((session) => session.finished_at && !exited(session))) {
    return { status: 'finished', link: null }
  }
  const newest = newestFirst[0]
  return newest && exited(newest) ? { status: 'exited' } : { status: 'waiting' }
}

/** Whether the owner left the page without finishing, under either of Plaid's names. */
function exited(session: PlaidLinkSession): boolean {
  return Boolean(session.exit || session.on_exit)
}

/** When a session started, in milliseconds; 0 when Plaid did not say. */
function startOf(session: PlaidLinkSession): number {
  return Date.parse(session.started_at ?? '') || 0
}

/** The bank a session linked, under whichever of Plaid's names it came. */
function linkedIn(session: PlaidLinkSession): HostedLink | null {
  const added = session.results?.item_add_results?.find((item) => item.public_token)
  if (added?.public_token) return hostedLink(added.public_token, added.institution, added.accounts)
  const success = session.on_success
  if (success?.public_token) {
    const metadata = success.metadata
    return hostedLink(success.public_token, metadata?.institution, metadata?.accounts)
  }
  return null
}

function hostedLink(
  publicToken: string,
  institution: PlaidInstitution | null | undefined,
  accounts: PlaidPickedAccount[] | null | undefined,
): HostedLink {
  const { institution_id: id, name } = institution ?? {}
  return {
    publicToken,
    // Only a bank Plaid fully named can be checked against the banks already connected.
    institution: id && name ? { id, name } : null,
    accounts: (accounts ?? []).map((account) => ({
      name: account.name ?? '',
      mask: account.mask ?? null,
    })),
  }
}
