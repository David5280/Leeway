// Why each card gets what it gets from this paycheck: its amount beside what
// it owed when the plan was made, with the reason the split itself gives
// (splitCards.ts), so the explanation can never drift from the plan. A card
// that gets nothing is here too, since "why nothing?" is the same question. Pure.

import type { PaycheckSplit, SplitDebt } from './split.js'
import { debtReason, inOrder, payoffOrder } from './splitCards.js'

export interface CardShare {
  accountId: string
  name: string
  /** What this paycheck pays it, its minimum included. */
  amountCents: number
  /** Why this amount, in one short line, with no date or amount in it. */
  reason: string
  /** Yearly rate in basis points; null when unknown. */
  aprBps: number | null
  /** What it owed on its last statement as this was planned, or in all without one. */
  owedCents: number
  /** Whether owedCents is a statement's. */
  onStatement: boolean
  /** What of it stays owed once this is paid. */
  leftCents: number
  /** About how much interest a month the payment saves. */
  interestSavedCents: number
}

/** Paid whole, then paid in part, then nothing: the order the money reaches them. */
function turn({ amountCents, leftCents }: CardShare): number {
  if (amountCents === 0) return 2
  return leftCents === 0 ? 0 : 1
}

/** One card's share, from what it owed and its line in the split; no line means it owed nothing yet. */
function shareOf(split: PaycheckSplit, debt: SplitDebt, rank: number): CardShare {
  const line = split.lines.find((one) => one.accountId === debt.accountId)
  const amountCents = line?.amountCents ?? 0
  const onStatement = debt.statementCents > 0
  const owedCents = onStatement ? debt.statementCents : debt.paydownCents
  return {
    accountId: debt.accountId,
    name: debt.name,
    amountCents,
    reason: debtReason(debt, amountCents, split, rank),
    aprBps: debt.aprBps,
    owedCents,
    onStatement,
    leftCents: Math.max(0, owedCents - amountCents),
    interestSavedCents: line?.interestSavedCents ?? 0,
  }
}

/** Every card and loan's share, in the order the money reaches them; empty for a split with no debts recorded. */
export function cardShares(split: PaycheckSplit): CardShare[] {
  const debts = split.debts ?? []
  const ranked = payoffOrder(debts, split.payoffOrder)
  return inOrder(debts, split.payoffOrder)
    .map((debt) => shareOf(split, debt, ranked.indexOf(debt)))
    .sort((a, b) => turn(a) - turn(b))
}
