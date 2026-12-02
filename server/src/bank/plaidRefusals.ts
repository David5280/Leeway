// What Plaid refuses when a Link token asks for more than this Plaid account
// allows. Each refusal is dropped and the token asked for again without it,
// so the owner can still link; anything else is a real failure.

import type { BankError } from './provider.js'

/**
 * Products the owner agrees to share beside transactions, which Plaid only
 * reads when asked: Liabilities, for cards' and loans' due dates and rates.
 */
export const CONSENTED_PRODUCTS = ['liabilities']

/** Plaid naming one of those products, as in "liabilities not supported by Acme Bank". */
const NAMES_PRODUCT = new RegExp(`\\b(${CONSENTED_PRODUCTS.join('|')})\\b`, 'i')

/**
 * Asking to share those products' details where they cannot be: this Plaid
 * account is not enabled for one, or, when reconnecting, the bank does not
 * offer it ("liabilities not supported by ...").
 */
export const isConsentRefusal = (error: BankError) =>
  error.code === 'INVALID_PRODUCT' ||
  (error.code === 'INVALID_FIELD' &&
    /not supported/i.test(error.detail) &&
    NAMES_PRODUCT.test(error.detail))

/** A redirect URI not on the Plaid dashboard's allowed list, or not https. */
export const isRedirectRefusal = (error: BankError) =>
  error.code === 'INVALID_FIELD' && /redirect/i.test(error.detail)

/** Codes for a failure that passes, which no request without the hosted page would fix. */
const PASSING = /RATE_LIMIT|INTERNAL_SERVER_ERROR|PLANNED_MAINTENANCE/

/**
 * The hosted page refused. Plaid has no single code for it, so any answer
 * with a code counts, except a login to fix, a failure that passes, and no
 * answer at all (no code, or only an HTTP status): those would fail without
 * the page too, and dropping it would strand the Home Screen app's sign-in.
 */
export const isHostedRefusal = (error: BankError) =>
  error.code !== null &&
  !/^\d+$/.test(error.code) &&
  !error.needsReauth &&
  !PASSING.test(error.code)
