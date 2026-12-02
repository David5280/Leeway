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
 * Where the newest session of a hosted page stands. The newest decides: an
 * owner who closed the page and opened it again started another.
 */
export function toHostedLinkResult(sessions: PlaidLinkSession[]): HostedLinkResult {
  const session = newest(sessions)
  if (!session) return { status: 'waiting' }
  const link = linkedIn(session)
  if (link) return { status: 'finished', link }
  if (session.exit || session.on_exit) return { status: 'exited' }
  // Finished with no bank and no exit: a repaired login needs no new token.
  return session.finished_at ? { status: 'finished', link: null } : { status: 'waiting' }
}

/** The session started last; Plaid's times are ISO strings, which sort as text. */
function newest(sessions: PlaidLinkSession[]): PlaidLinkSession | null {
  let found: PlaidLinkSession | null = null
  for (const session of sessions) {
    if (!found || (session.started_at ?? '') > (found.started_at ?? '')) found = session
  }
  return found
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
