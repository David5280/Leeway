// Two cards sharing SPLIT's $200 (playbook.ts), as get_payday_playbook gives
// them: one statement paid whole, then part of a bigger one at a higher rate.

import type { CardShare } from '../pages/plan/payday/cardSharesText'

/** A statement of $50 paid whole. */
export const CLEARED: CardShare = {
  accountId: 'card-b',
  name: 'Store Card',
  amountCents: 5_000,
  reason: 'Pays off the statement, so it costs no interest.',
  aprBps: 1999,
  dueDate: null,
  owedCents: 5_000,
  onStatement: true,
  leftCents: 0,
  interestSavedCents: 83,
}

/** $150 of a $600 statement. */
export const PART: CardShare = {
  accountId: 'card-a',
  name: 'Acme Card',
  amountCents: 15_000,
  reason:
    "All that's left goes here. What stays unpaid is charged interest, and so is each new purchase.",
  aprBps: 2499,
  dueDate: '2026-10-20',
  owedCents: 60_000,
  onStatement: true,
  leftCents: 45_000,
  interestSavedCents: 312,
}

/** A card that gets nothing, as its last statement is paid. */
export const PAID: CardShare = {
  accountId: 'card-c',
  name: 'Paid Card',
  amountCents: 0,
  reason: 'Its last statement is paid. New charges come due on the next one.',
  aprBps: 2624,
  dueDate: null,
  owedCents: 0,
  onStatement: false,
  leftCents: 0,
  interestSavedCents: 0,
}

/** A card whose statement came after the paycheck was planned. */
export const LATE: CardShare = {
  ...PAID,
  reason: 'Nothing was due on it when this paycheck was planned. Your next plan counts it.',
  dueDate: '2026-10-28',
  owedCents: 80_000,
  onStatement: true,
  leftCents: 80_000,
}
