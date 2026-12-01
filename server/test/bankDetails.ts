import type { BankDetails } from '../src/domain/liabilities/details.js'

/** A card's details from its bank with nothing filled in, for tests to fill as they need. */
export const NO_DETAILS: BankDetails = {
  kind: 'credit',
  nextPaymentDueDate: null,
  minimumPaymentCents: null,
  lastStatementBalanceCents: null,
  lastStatementDate: null,
  lastPaymentCents: null,
  lastPaymentDate: null,
  isOverdue: null,
  aprPercent: null,
  rates: [],
  interestChargedCents: null,
  payoffDate: null,
  pastDueCents: null,
}
