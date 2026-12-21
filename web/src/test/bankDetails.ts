// A card's details from its bank with nothing filled in, for tests to fill as they need.

import type { Account } from '../api/client'

export type BankDetails = NonNullable<Account['bankDetails']>

export const NO_BANK_DETAILS: BankDetails = {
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
