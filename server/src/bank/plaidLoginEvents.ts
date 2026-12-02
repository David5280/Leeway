// What Plaid's codes say about a login: when the owner must sign in to their
// bank again, and what a webhook reports.

import type { BankWebhook } from './provider.js'

/** Error codes that mean the owner has to log in to their bank again. */
export const REAUTH_CODES = new Set([
  'ITEM_LOGIN_REQUIRED',
  'PENDING_EXPIRATION',
  'ACCESS_NOT_GRANTED',
  'INVALID_CREDENTIALS',
  'USER_PERMISSION_REVOKED',
])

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
