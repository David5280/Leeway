// What Plaid refuses when a Link token asks for more than this Plaid account
// allows. Each refusal is dropped and the token asked for again without it,
// so the owner can still link; anything else is a real failure.

import type { BankError } from './provider.js'

/**
 * Products the owner agrees to share beside transactions, which Plaid only
 * reads when asked: Liabilities, for cards' and loans' due dates and rates,
 * and Investments, for what investment accounts hold.
 */
const CONSENTED_PRODUCTS = ['liabilities', 'investments']

/**
 * What to ask consent for, best first: every product, then each alone (a
 * Plaid account enabled for only one of them), then none. Plaid's refusal
 * does not say which product it is not enabled for, so each is tried.
 */
export const CONSENT_LADDER: string[][] = [
  CONSENTED_PRODUCTS,
  ...CONSENTED_PRODUCTS.map((product) => [product]),
  [],
]

/** Sharing a product's details where this Plaid account is not enabled for it. */
export const isConsentRefusal = (error: BankError) => error.code === 'INVALID_PRODUCT'

/** A redirect URI not on the Plaid dashboard's allowed list, or not https. */
export const isRedirectRefusal = (error: BankError) =>
  error.code === 'INVALID_FIELD' && /redirect/i.test(error.message)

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
