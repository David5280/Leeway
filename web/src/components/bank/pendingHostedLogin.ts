// A bank sign-in left open on Plaid's hosted page, kept on this device.
//
// iOS often closes the Home Screen app while the owner is signing in to their
// bank in Safari. Plaid keeps the result, but the app that started over would
// not know to ask for it, so the sign-in is kept here once its page is opened,
// and the app picks it up when it starts again (ResumeHostedLogin).

import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { isAppleHomeScreenApp } from '../../lib/homeScreenApp'
import { CONNECT_ROUTES } from '../../routes'

export interface PendingHostedLogin {
  token: string
  hostedUrl: string
  /** The login it reconnects, or null for a new bank. */
  connectionId: string | null
  /** When its page was opened, in milliseconds. */
  openedAt: number
}

const KEY = 'leeway.hostedLogin'

/** Plaid's hosted page lasts 30 minutes, so an older sign-in has nothing left to pick up. */
const LASTS_MS = 30 * 60 * 1000

/** The address that picks a kept sign-in up (pages/BankReturn.tsx). */
export const RESUME_HOSTED_PATH = `${CONNECT_ROUTES.bankReturn}?hosted`

/** Keeps a sign-in whose hosted page was just opened. Storage that is off only loses the pick-up. */
export function keepHostedLogin(login: Omit<PendingHostedLogin, 'openedAt'>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...login, openedAt: Date.now() }))
  } catch {
    // Without storage, a sign-in cut off by iOS closing the app is simply tried again.
  }
}

/** The sign-in kept on this device while it can still finish; null otherwise. */
export function keptHostedLogin(): PendingHostedLogin | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as PendingHostedLogin | null
    return kept && Date.now() - kept.openedAt < LASTS_MS ? kept : null
  } catch {
    return null
  }
}

/** Forgets the kept sign-in once it has finished, one way or another. */
export function forgetHostedLogin(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing kept to forget.
  }
}

/**
 * When the Home Screen app starts with a sign-in still kept, goes to the page
 * that picks it up. Only on start: while the app stays open, the sign-in's own
 * panel is still there and picks it up itself.
 */
export function ResumeHostedLogin() {
  const navigate = useNavigate()
  // navigate changes with every page, so without this the owner would be sent
  // back here each time they went elsewhere with a sign-in still kept.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (isAppleHomeScreenApp() && keptHostedLogin()) {
      void navigate(RESUME_HOSTED_PATH, { replace: true })
    }
  }, [navigate])
  return null
}
