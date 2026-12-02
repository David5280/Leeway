// Plaid's own bank login window, opened as soon as it has loaded.
//
// Banks that sign in on their own site (Chase among them) send the owner back
// to Leeway's return page (pages/BankReturn.tsx). On a phone that page often
// opens in the browser rather than the installed app, and the sign-in is
// finished there. The window left open in the app would then wait forever on
// a blank screen, so when the owner comes back to the app it asks the server
// how its sign-in stands, and closes once the return page has taken it over.
//
// Plaid opens most such banks in a new tab rather than leaving, though. From
// the app added to an iPhone's Home Screen that tab is Safari, which can
// never hand back, so there the sign-in runs on Plaid's hosted page instead
// (HostedSignIn), whenever Plaid gave one.

import { useEffect, useRef } from 'react'
import { usePlaidLink } from 'react-plaid-link'
import { call } from '../../api/client'
import { isAppleHomeScreenApp } from '../../lib/homeScreenApp'
import { HostedSignIn } from './HostedSignIn'
import { pickedLink, type PickedLink } from './linking'

export interface PlaidWindowProps {
  token: string
  /** The login it reconnects, or null for a new bank. */
  connectionId: string | null
  /** Plaid's hosted page for the token, asked for on the Home Screen app; opened in its place. */
  hostedUrl?: string | null
  /** On the return page: the address the bank sent the owner back to, so Plaid picks up there. */
  receivedRedirectUri?: string
  /**
   * The bank and accounts picked, for link_bank; null when Plaid repaired a
   * login without handing back a new token, which only a reconnect needs.
   */
  onSuccess: (link: PickedLink | null) => void
  onExit: () => void
  /** The return page saved the sign-in this window started; it closes without a token. */
  onFinishedElsewhere?: () => void
}

/**
 * Opens Plaid's window for a link token and reports how it went. Leeway only
 * sees what the window hands back: a public token and which bank and accounts
 * were picked, never the login itself.
 */
export function PlaidWindow({ hostedUrl, ...props }: PlaidWindowProps) {
  return hostedUrl ? <HostedSignIn url={hostedUrl} {...props} /> : <InAppWindow {...props} />
}

function InAppWindow({
  token,
  receivedRedirectUri,
  onSuccess,
  onExit,
  onFinishedElsewhere,
}: Omit<PlaidWindowProps, 'hostedUrl'>) {
  const { open, ready } = usePlaidLink({
    token,
    ...(receivedRedirectUri ? { receivedRedirectUri } : {}),
    // Plaid can finish without a token; treat that like closing the window so the button frees up.
    onSuccess: (publicToken, metadata) =>
      publicToken ? onSuccess(pickedLink(publicToken, metadata)) : onExit(),
    onExit: () => onExit(),
  })
  useEffect(() => {
    if (ready) open()
  }, [ready, open])
  // The return page's own window is where the sign-in finishes, so only the first window checks.
  useHandedOver(receivedRedirectUri ? null : token, { finished: onFinishedElsewhere, exit: onExit })
  return null
}

/**
 * Each time the owner comes back to this page, asks how the sign-in `token`
 * started stands. Saved elsewhere calls `finished`; taken over by the return
 * page, replaced or expired calls `exit`, as closing the window would; still
 * waiting here does nothing. A failed check changes nothing either.
 */
function useHandedOver(token: string | null, on: { finished?: () => void; exit: () => void }) {
  // The callbacks change every render; kept in a ref so a re-render (the page
  // refreshing its data on return) never drops an answer still on its way.
  const latest = useRef(on)
  useEffect(() => {
    latest.current = on
  })
  useEffect(() => {
    if (!token || !latest.current.finished) return
    const linkToken = token
    // Coming back can fire more than one of the events below: one question at
    // a time, and nothing more once the window has been closed.
    let asking = false
    let closed = false
    async function check() {
      if (document.visibilityState !== 'visible') {
        // A question cut off when iOS put the app away may never come back; ask afresh next time.
        asking = false
        return
      }
      if (asking || closed) return
      asking = true
      const answer = await call('bank_login_state', { linkToken }).catch(() => null)
      asking = false
      if (closed || !answer || answer.state === 'waiting') return
      closed = true
      if (answer.state === 'finished') latest.current.finished?.()
      else latest.current.exit()
    }
    // The Home Screen app on iOS does not always say it is visible again, so
    // there a regained focus or a page restored from memory asks as well.
    // Elsewhere focus also returns as Plaid's own pop-up closes, too early to ask.
    const events = isAppleHomeScreenApp() ? ['focus', 'pageshow'] : []
    document.addEventListener('visibilitychange', check)
    for (const event of events) window.addEventListener(event, check)
    return () => {
      closed = true
      document.removeEventListener('visibilitychange', check)
      for (const event of events) window.removeEventListener(event, check)
    }
  }, [token])
}
