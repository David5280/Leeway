// Plaid's failures as errors the owner can read. Plaid's own wording is for
// developers ("Update mode: liabilities not supported by ... INVALID_FIELD"),
// so the owner sees Plaid's message meant for people when it gives one, or
// plain words. The developer's wording stays on the error as its detail, for
// the code that decides what to retry (plaidRefusals.ts).

import { BankError } from './provider.js'

/** Error codes that mean the owner has to log in to their bank again. */
export const REAUTH_CODES = new Set([
  'ITEM_LOGIN_REQUIRED',
  'PENDING_EXPIRATION',
  'ACCESS_NOT_GRANTED',
  'INVALID_CREDENTIALS',
  'USER_PERMISSION_REVOKED',
])

export const LOG_IN_AGAIN = 'The bank needs you to log in again'
export const BANK_TROUBLE =
  "Plaid couldn't finish that with your bank just now. Try again in a few minutes."
export const PLAID_UNREACHABLE = "Leeway couldn't reach Plaid just now. Try again in a few minutes."

/** Plaid's answer to a failed request (its body, and the HTTP status) as a BankError. */
export function plaidFailure(body: Record<string, unknown>, status: number): BankError {
  const code = String(body.error_code ?? status)
  const reauth = REAUTH_CODES.has(code)
  const forPeople = typeof body.display_message === 'string' ? body.display_message.trim() : ''
  const shown = forPeople || (reauth ? LOG_IN_AGAIN : BANK_TROUBLE)
  const detail = `${String(body.error_message ?? 'Plaid request failed')} (${code})`
  return new BankError(shown, reauth, code, detail)
}

/** A request that never reached Plaid (offline, timed out). */
export function plaidUnreachable(cause: string): BankError {
  return new BankError(PLAID_UNREACHABLE, false, null, `Could not reach Plaid: ${cause}`)
}
