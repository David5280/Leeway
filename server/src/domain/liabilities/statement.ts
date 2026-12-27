// What is left to pay of a card's latest statement, from what its bank says.
// Pure, and shared with the web app, so the paycheck plan, the interest
// figures and a card's own page never disagree on whether it is paid.

import { laterOnStatement, type PlannedCard } from '../paymentPlans/plan.js'
import type { BankDetails } from './details.js'

type Payments = Pick<BankDetails, 'lastPaymentDate' | 'lastPaymentCents' | 'lastStatementDate'>

/** The bank's last payment, when it came after the latest statement (so toward it). */
export function bankPaidSinceStatement(details: Payments): number {
  const { lastPaymentDate, lastPaymentCents, lastStatementDate } = details
  if (!lastPaymentDate || !lastPaymentCents || !lastStatementDate) return 0
  return lastPaymentDate > lastStatementDate ? lastPaymentCents : 0
}

/** What says how much of a card's statement is left. */
export type StatementCard = Pick<PlannedCard, 'paymentPlans'> & {
  bankDetails: (Payments & Pick<BankDetails, 'kind' | 'lastStatementBalanceCents'>) | null
}

/**
 * What is left to pay of a card's statement for it to cost no interest, never
 * below zero: the statement balance, less what is on a 0% payment plan and
 * not asked for yet (paymentPlans/plan.ts). Null for a loan, or when the bank
 * gives no statement balance. `paidCents` is what
 * reached the card since the statement as read here (cardDue.ts), where it is
 * known: the larger of the two counts, since either can lag.
 */
export function statementLeft(
  { paymentPlans, bankDetails }: StatementCard,
  paidCents = 0,
): number | null {
  const statement = bankDetails?.lastStatementBalanceCents ?? null
  if (bankDetails?.kind !== 'credit' || statement === null) return null
  const askedCents = statement - laterOnStatement({ paymentPlans, bankDetails })
  return Math.max(0, askedCents - Math.max(paidCents, bankPaidSinceStatement(bankDetails)))
}
