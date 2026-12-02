// Reconnecting a bank that is already connected, through Plaid's update mode.

import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { call } from '../../api/client'
import { useActionMutation } from '../../api/hooks'
import { isAppleHomeScreenApp } from '../../lib/homeScreenApp'
import { useReloadHold } from '../../lib/update/useReloadHold'
import { ErrorNote } from '../ui'
import { PlaidWindow } from './PlaidWindow'

/**
 * A sign-in to finish on the return page: one the bank sent the owner back
 * to (`receivedRedirectUri`), or one on Plaid's hosted page that iOS cut off
 * by closing the Home Screen app (`hostedUrl`).
 */
export type ResumedLogin =
  | { token: string; receivedRedirectUri: string; hostedUrl?: undefined }
  | { token: string; hostedUrl: string; receivedRedirectUri?: undefined }

/**
 * Opens Plaid's window for a login Leeway already has: to sign in again when
 * it broke, or, with `chooseAccounts`, to share accounts left out before.
 * Plaid keeps the same Item, so this never uses another of its connections,
 * and the bank keeps its history here. With `resume`, the window opens at
 * once to finish a sign-in the bank sent the owner back from.
 */
export function ReconnectButton({
  connectionId,
  chooseAccounts = false,
  label = 'Reconnect',
  className = 'btn small',
  resume,
  onDone,
  onExit,
}: {
  connectionId: string
  chooseAccounts?: boolean
  label?: string
  className?: string
  resume?: ResumedLogin
  onDone?: () => void
  /** Plaid's window closed without finishing. */
  onExit?: () => void
}) {
  const [token, setToken] = useState<string | null>(resume?.token ?? null)
  const [hostedUrl, setHostedUrl] = useState<string | null>(resume?.hostedUrl ?? null)
  const client = useQueryClient()
  const [error, setError] = useState<unknown>(null)
  const [starting, setStarting] = useState(false)
  const repaired = useActionMutation('bank_reconnected')
  const busy = starting || token !== null || repaired.isPending
  // A new build waits while Plaid's window is open or the repair is saved.
  useReloadHold(busy)

  async function start() {
    setError(null)
    setStarting(true)
    try {
      const input = {
        connectionId,
        ...(chooseAccounts ? { chooseAccounts } : {}),
        // The Home Screen app signs in on Plaid's hosted page (HostedSignIn).
        ...(isAppleHomeScreenApp() ? { hosted: true } : {}),
      }
      const { linkToken, hostedLinkUrl } = await call('create_link_token', input)
      setHostedUrl(hostedLinkUrl)
      setToken(linkToken)
    } catch (caught) {
      setError(caught)
    } finally {
      setStarting(false)
    }
  }

  async function finish() {
    setToken(null)
    try {
      await repaired.mutateAsync({ connectionId })
      onDone?.()
    } catch (caught) {
      setError(caught)
    }
  }

  /** The bank's return page finished it: close this window and show what changed. */
  function finishedElsewhere() {
    setToken(null)
    void client.invalidateQueries()
    onDone?.()
  }

  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={() => void start()}>
        {repaired.isPending ? 'Pulling in your accounts' : label}
      </button>
      {token && (
        <PlaidWindow
          token={token}
          connectionId={connectionId}
          hostedUrl={hostedUrl}
          receivedRedirectUri={token === resume?.token ? resume.receivedRedirectUri : undefined}
          onSuccess={() => void finish()}
          onExit={() => {
            setToken(null)
            onExit?.()
          }}
          onFinishedElsewhere={finishedElsewhere}
        />
      )}
      <ErrorNote error={error} />
    </>
  )
}
