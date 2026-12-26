// A card's or loan's details from its bank (account_liabilities), as an
// account carries them: when the next payment is due and how much, the last
// statement and payment, whether it is overdue, and its rates.

import type { BankApr } from '../../bank/provider.js'
import type { IsoDate } from '../../lib/dates.js'
import { OWN_INTEREST_COLUMN } from './interestCharges.js'

export interface BankRate {
  type: BankApr['type']
  /** Such as 24.99. */
  aprPercent: number
  /** The part of the balance charged at this rate, when the bank says. */
  balanceCents: number | null
  /** Interest this rate added on the latest statement, when the bank says. */
  interestCents: number | null
}

export interface BankDetails {
  kind: 'credit' | 'student' | 'mortgage'
  nextPaymentDueDate: IsoDate | null
  /** The minimum on the latest statement; for a mortgage, its monthly payment. */
  minimumPaymentCents: number | null
  /** Paying this by the due date leaves a card no interest to charge. */
  lastStatementBalanceCents: number | null
  lastStatementDate: IsoDate | null
  lastPaymentCents: number | null
  lastPaymentDate: IsoDate | null
  isOverdue: boolean | null
  /** A card's purchase APR, or a loan's interest rate, such as 24.99. */
  aprPercent: number | null
  /** Every APR a card lists, such as a 0% promotional rate on part of the balance. */
  rates: BankRate[]
  /** Interest charged on the latest statement: the bank's word, else the card's own transactions. */
  interestChargedCents: number | null
  /** When a student loan is expected to be paid off, or a mortgage matures. */
  payoffDate: IsoDate | null
  /** What a mortgage is behind by. */
  pastDueCents: number | null
}

/**
 * The columns an account read selects for its bank details, as one object, or
 * null for an account the bank says nothing more about. Needs
 * `LEFT JOIN account_liabilities l ON l.account_id = a.id`.
 */
export const BANK_DETAILS_COLUMN = `
  CASE WHEN l.account_id IS NULL THEN NULL ELSE json_build_object(
    'kind', l.kind, 'nextPaymentDueDate', l.next_payment_due_date,
    'minimumPaymentCents', l.minimum_payment_cents,
    'lastStatementBalanceCents', l.last_statement_balance_cents,
    'lastStatementDate', l.last_statement_date, 'lastPaymentCents', l.last_payment_cents,
    'lastPaymentDate', l.last_payment_date, 'isOverdue', l.is_overdue, 'aprBps', l.apr_bps,
    'aprs', l.aprs, 'interestChargedCents', coalesce(l.interest_charged_cents, ${OWN_INTEREST_COLUMN}),
    'payoffDate', l.payoff_date, 'pastDueCents', l.past_due_cents
  ) END`

/** The bank details as stored: rates in basis points, as the bank's rows keep them. */
export type StoredBankDetails = Omit<BankDetails, 'aprPercent' | 'rates'> & {
  aprBps: number | null
  aprs: BankApr[]
}

/** Basis points as a percentage: 2499 is 24.99. */
const percent = (bps: number) => bps / 100

/** Stored details with their rates as percentages, the way accounts show rates. */
export function toBankDetails(stored: StoredBankDetails | null): BankDetails | null {
  if (!stored) return null
  const { aprBps, aprs, ...rest } = stored
  return {
    ...rest,
    aprPercent: aprBps === null ? null : percent(aprBps),
    rates: aprs.map(({ aprBps: bps, ...rate }) => ({ ...rate, aprPercent: percent(bps) })),
  }
}
