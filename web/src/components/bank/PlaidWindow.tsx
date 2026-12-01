// Plaid's own bank login window, opened as soon as it has loaded.
//
// Banks that sign in on their own site (Chase among them) send the owner back
// to Leeway's return page (pages/BankReturn.tsx). On a phone that page often
// opens in the browser rather than the installed app, and the sign-in is
// finished there. The window left open in the app would then wait forever on
// a blank screen, so it closes itself once the owner comes back to the app
// and the server says the sign-in it started is no longer waiting.

import { useEffect } from 'react'
import { usePlaidLink, type PlaidLinkOnSuccessMetadata } from 'react-plaid-link'
import { call } from '../../api/client'

/**
 * Opens Plaid's window for a link token and reports how it went. Leeway only
 * sees what the window hands back: a public token and which bank and accounts
 * were picked, never the login itself.
 */
export function PlaidWindow({
  token,
  receivedRedirectUri,
  onSuccess,
  onExit,
  onFinishedElsewhere,
}: {
  token: string
  /** On the return page: the address the bank sent the owner back to, so Plaid picks up there. */
  receivedRedirectUri?: string
  onSuccess: (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => void
  onExit: () => void
  /** The sign-in this window started was finished, or started again, somewhere else. */
  onFinishedElsewhere?: () => void
}) {
  const { open, ready } = usePlaidLink({
    token,
    ...(receivedRedirectUri ? { receivedRedirectUri } : {}),
    // Plaid can finish without a token; treat that like closing the window so the button frees up.
    onSuccess: (publicToken, metadata) =>
      publicToken ? onSuccess(publicToken, metadata) : onExit(),
    onExit: () => onExit(),
  })
  useEffect(() => {
    if (ready) open()
  }, [ready, open])
  useFinishedElsewhere(token, onFinishedElsewhere)
  return null
}

/**
 * Calls `onFinished` when the owner comes back to this page and the server's
 * waiting sign-in is no longer `token`. A failed check changes nothing: the
 * window stays as it was, and closing it by hand still works.
 */
function useFinishedElsewhere(token: string, onFinished?: () => void) {
  useEffect(() => {
    if (!onFinished) return
    let stillOpen = true
    async function check() {
      if (document.visibilityState !== 'visible') return
      const pending = await call('pending_bank_login').catch(() => undefined)
      if (stillOpen && pending !== undefined && pending?.linkToken !== token) onFinished?.()
    }
    document.addEventListener('visibilitychange', check)
    return () => {
      stillOpen = false
      document.removeEventListener('visibilitychange', check)
    }
  }, [token, onFinished])
}
