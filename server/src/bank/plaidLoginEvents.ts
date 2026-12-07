// What a Plaid webhook reports about a login.

import { REAUTH_CODES } from './plaidErrors.js'
import type { BankWebhook } from './provider.js'

/** What a Plaid webhook means for a login. */
export function webhookEvent(body: {
  webhook_type?: string
  webhook_code?: string
  error?: { error_code?: string } | null
}): BankWebhook['event'] {
  const { webhook_type: type, webhook_code: code } = body
  if (type === 'TRANSACTIONS' && code === 'SYNC_UPDATES_AVAILABLE') return 'sync'
  if (type === 'ITEM' && code === 'LOGIN_REPAIRED') return 'repaired'
  if (type === 'ITEM' && (code === 'PENDING_EXPIRATION' || code === 'PENDING_DISCONNECT')) {
    return 'needs_reauth'
  }
  if (type === 'ITEM' && code === 'ERROR' && REAUTH_CODES.has(body.error?.error_code ?? '')) {
    return 'needs_reauth'
  }
  return 'ignored'
}
