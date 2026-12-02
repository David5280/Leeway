// A bank sign-in on Plaid's own page (Hosted Link).
//
// The app added to an iPhone's Home Screen cannot finish a bank sign-in in
// Plaid's window: banks like Chase open in Safari, which cannot hand the
// result back. So there the app opens Plaid's hosted page in Safari instead,
// and when the owner comes back it asks here how the sign-in went.

import type { HostedLink } from '../bank/provider.js'
import type { AppContext } from '../context.js'
import { bankFailure, requireBank } from './bank.js'
import { knownLink } from './linkSessions.js'

/**
 * Where a hosted sign-in stands: still going; closed without finishing;
 * linked, with what link_bank (or, for a reconnect, bank_reconnected) saves;
 * a reconnect Plaid finished without a new token; already saved; or gone.
 */
export type HostedLoginResult =
  | { status: 'waiting' | 'exited' | 'reconnected' | 'saved' | 'gone' }
  | { status: 'linked'; link: HostedLink }

/** How the sign-in on the hosted page of `linkToken` went. Only a window opened here is read. */
export async function hostedLoginResult(
  ctx: AppContext,
  linkToken: string,
): Promise<HostedLoginResult> {
  const known = await knownLink(ctx.db, linkToken)
  if (!known) return { status: 'gone' }
  if (known.state === 'finished') return { status: 'saved' }
  const bank = requireBank(ctx)
  let result
  try {
    result = await bank.getHostedLinkResult(linkToken)
  } catch (error) {
    throw bankFailure(error)
  }
  if (result.status !== 'finished') return result
  if (result.link) return { status: 'linked', link: result.link }
  // Only a repaired login needs no new token; a new bank without one was never linked.
  return { status: known.connectionId ? 'reconnected' : 'exited' }
}
