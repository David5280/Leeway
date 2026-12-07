// What Plaid refuses when a Link token asks for more than this Plaid account
// allows. Each refusal is dropped and the token asked for again without it,
// so the owner can still link; anything else is a real failure.

import type { BankError } from './provider.js'

/**
 * Products the owner agrees to share beside transactions, which Plaid only
 * reads when asked: Liabilities, for cards' and loans' due dates and rates,
 * and Investments, for what investment accounts hold.
 */
export const CONSENTED_PRODUCTS = ['liabilities', 'investments']

/**
 * What to ask consent for, best first: every product, then each alone (a
 * Plaid account enabled for only one of them), then none. Plaid's
 * INVALID_PRODUCT does not say which product, so each is tried in turn.
 */
export const CONSENT_LADDER: string[][] = [
  CONSENTED_PRODUCTS,
  ...CONSENTED_PRODUCTS.map((product) => [product]),
  [],
]

/** Whether Plaid's words name `product`, as in "liabilities not supported by Acme Bank". */
const names = (detail: string, product: string) => new RegExp(`\\b${product}\\b`, 'i').test(detail)

/**
 * Asking to share those products' details where they cannot be: this Plaid
 * account is not enabled for one, or, when reconnecting, the bank does not
 * offer it ("liabilities not supported by ...").
 */
export const isConsentRefusal = (error: BankError) =>
  error.code === 'INVALID_PRODUCT' ||
  (error.code === 'INVALID_FIELD' &&
    /not supported/i.test(error.detail) &&
    CONSENTED_PRODUCTS.some((product) => names(error.detail, product)))

/**
 * What to ask consent for after `error` refused `consent`, or null when the
 * error is no consent refusal or nothing is left to drop. A refusal naming a
 * product drops only that one, so a bank without Liabilities still shares
 * Investments; one naming none steps down the ladder.
 */
export function consentAfter(consent: string[], error: BankError): string[] | null {
  if (consent.length === 0 || !isConsentRefusal(error)) return null
  const named = consent.filter((product) => names(error.detail, product))
  if (named.length > 0) return consent.filter((product) => !named.includes(product))
  // Never the last rung, which asks for nothing; one off the ladder starts at its top.
  const step = CONSENT_LADDER.findIndex((rung) => rung.join() === consent.join())
  return CONSENT_LADDER[step + 1]!
}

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
