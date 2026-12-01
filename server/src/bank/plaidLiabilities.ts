// Plaid's Liabilities product in Leeway's terms: what a card or loan owes
// next and when, its last statement and payment, and its rates. Pure: the
// response of /liabilities/get comes in, BankLiability rows come out.

import type { IsoDate } from '../lib/dates.js'
import { toCentsOrNull } from '../lib/money.js'
import type { BankApr, BankLiability, LiabilitiesResult } from './provider.js'

interface PlaidApr {
  apr_percentage: number
  apr_type: string
  balance_subject_to_apr: number | null
  interest_charge_amount: number | null
}

interface PlaidCredit {
  account_id: string | null
  aprs: PlaidApr[] | null
  is_overdue: boolean | null
  last_payment_amount: number | null
  last_payment_date: IsoDate | null
  last_statement_issue_date: IsoDate | null
  last_statement_balance: number | null
  minimum_payment_amount: number | null
  next_payment_due_date: IsoDate | null
}

interface PlaidStudent {
  account_id: string | null
  interest_rate_percentage: number | null
  is_overdue: boolean | null
  last_payment_amount: number | null
  last_payment_date: IsoDate | null
  last_statement_balance: number | null
  last_statement_issue_date: IsoDate | null
  minimum_payment_amount: number | null
  next_payment_due_date: IsoDate | null
  expected_payoff_date: IsoDate | null
}

interface PlaidMortgage {
  account_id: string
  interest_rate: { percentage: number | null } | null
  last_payment_amount: number | null
  last_payment_date: IsoDate | null
  maturity_date: IsoDate | null
  next_monthly_payment: number | null
  next_payment_due_date: IsoDate | null
  past_due_amount: number | null
}

export interface PlaidLiabilities {
  liabilities: {
    credit?: PlaidCredit[] | null
    student?: PlaidStudent[] | null
    mortgage?: PlaidMortgage[] | null
  }
}

/**
 * Plaid's failures that mean there is nothing to read: this login has no card
 * or loan it can describe, or this Plaid account is not enabled for
 * Liabilities, which no reconnect would change.
 */
const NONE_CODES = new Set(['NO_LIABILITY_ACCOUNTS', 'PRODUCTS_NOT_SUPPORTED', 'INVALID_PRODUCT'])

/**
 * Plaid's failures that mean the owner never agreed to share these details:
 * a login linked before Leeway asked for them. Reconnecting asks (update mode).
 */
const CONSENT_CODES = new Set([
  'ADDITIONAL_CONSENT_REQUIRED',
  'ACCESS_NOT_GRANTED',
  'INVALID_PRODUCT',
])

/**
 * What a failed /liabilities/get means, or null for a failure worth throwing:
 * the bank being down, or a login that needs signing in again.
 */
export function liabilitiesFailure(code: string | null): LiabilitiesResult | null {
  if (code && NONE_CODES.has(code)) return { status: 'none' }
  if (code && CONSENT_CODES.has(code)) return { status: 'needs_consent' }
  return null
}

/** A percentage, like 24.99, in basis points (2499), or null when not a usable rate. */
function basisPoints(percent: number | null | undefined): number | null {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return null
  const bps = Math.round(percent * 100)
  return bps >= 0 && bps <= 10_000 ? bps : null
}

const APR_TYPES: Record<string, BankApr['type']> = {
  purchase_apr: 'purchase',
  cash_apr: 'cash',
  balance_transfer_apr: 'balance_transfer',
  special: 'special',
}

function toApr(apr: PlaidApr): BankApr | null {
  const type = APR_TYPES[apr.apr_type]
  const aprBps = basisPoints(apr.apr_percentage)
  if (!type || aprBps === null) return null
  return {
    type,
    aprBps,
    balanceCents: toCentsOrNull(apr.balance_subject_to_apr),
    interestCents: toCentsOrNull(apr.interest_charge_amount),
  }
}

/** Fields no lender of this kind sends, so each kind below sets only its own. */
const BLANK = {
  nextPaymentDueDate: null,
  minimumPaymentCents: null,
  lastStatementBalanceCents: null,
  lastStatementDate: null,
  lastPaymentCents: null,
  lastPaymentDate: null,
  isOverdue: null,
  aprBps: null,
  aprs: [],
  payoffDate: null,
  pastDueCents: null,
} satisfies Omit<BankLiability, 'providerAccountId' | 'kind'>

/** A card's details. Its headline rate is the purchase APR, the one new spending is charged. */
function fromCredit(card: PlaidCredit & { account_id: string }): BankLiability {
  const aprs = (card.aprs ?? []).map(toApr).filter((apr): apr is BankApr => apr !== null)
  return {
    ...BLANK,
    providerAccountId: card.account_id,
    kind: 'credit',
    nextPaymentDueDate: card.next_payment_due_date,
    minimumPaymentCents: toCentsOrNull(card.minimum_payment_amount),
    lastStatementBalanceCents: toCentsOrNull(card.last_statement_balance),
    lastStatementDate: card.last_statement_issue_date,
    lastPaymentCents: toCentsOrNull(card.last_payment_amount),
    lastPaymentDate: card.last_payment_date,
    isOverdue: card.is_overdue,
    aprBps: aprs.find((apr) => apr.type === 'purchase')?.aprBps ?? null,
    aprs,
  }
}

function fromStudent(loan: PlaidStudent & { account_id: string }): BankLiability {
  return {
    ...BLANK,
    providerAccountId: loan.account_id,
    kind: 'student',
    nextPaymentDueDate: loan.next_payment_due_date,
    minimumPaymentCents: toCentsOrNull(loan.minimum_payment_amount),
    lastStatementBalanceCents: toCentsOrNull(loan.last_statement_balance),
    lastStatementDate: loan.last_statement_issue_date,
    lastPaymentCents: toCentsOrNull(loan.last_payment_amount),
    lastPaymentDate: loan.last_payment_date,
    isOverdue: loan.is_overdue,
    aprBps: basisPoints(loan.interest_rate_percentage),
    payoffDate: loan.expected_payoff_date,
  }
}

/** A mortgage is overdue when the lender says it is behind. */
function fromMortgage(loan: PlaidMortgage): BankLiability {
  const pastDueCents = toCentsOrNull(loan.past_due_amount)
  return {
    ...BLANK,
    providerAccountId: loan.account_id,
    kind: 'mortgage',
    nextPaymentDueDate: loan.next_payment_due_date,
    minimumPaymentCents: toCentsOrNull(loan.next_monthly_payment),
    lastPaymentCents: toCentsOrNull(loan.last_payment_amount),
    lastPaymentDate: loan.last_payment_date,
    isOverdue: pastDueCents === null ? null : pastDueCents > 0,
    aprBps: basisPoints(loan.interest_rate?.percentage),
    payoffDate: loan.maturity_date,
    pastDueCents,
  }
}

/** Plaid may list a card or loan it cannot tie to an account; those are of no use here. */
const hasAccount = <T extends { account_id: string | null }>(
  row: T,
): row is T & { account_id: string } => row.account_id !== null

/** Every card and loan in a /liabilities/get response, in Leeway's terms. */
export function toBankLiabilities({ liabilities }: PlaidLiabilities): BankLiability[] {
  return [
    ...(liabilities.credit ?? []).filter(hasAccount).map(fromCredit),
    ...(liabilities.student ?? []).filter(hasAccount).map(fromStudent),
    ...(liabilities.mortgage ?? []).map(fromMortgage),
  ]
}
