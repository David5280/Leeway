// Why each card gets what it gets from this paycheck: its amount beside what
// it owed when the plan was made, with the reason the split itself gives
// (splitCards.ts), so the explanation can never drift from the plan. A card
// that gets nothing is here too, since "why nothing?" is the same question. Pure.

import type { IsoDate } from '../../lib/dates.js'
import type { PaycheckSplit, SplitDebt, SplitLine } from './split.js'
import { debtReason, inOrder, payoffOrder, unplannedReason } from './splitCards.js'

export interface CardShare {
  accountId: string
  name: string
  /** What this paycheck pays it, its minimum included. */
  amountCents: number
  /** Why this amount, in one short line, with no date or amount in it. */
  reason: string
  /** Yearly rate in basis points; null when unknown. */
  aprBps: number | null
  /** When its next minimum is due; null when none is owed. */
  dueDate: IsoDate | null
  /** What it owed on its last statement, or in all without one. */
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

/** One card's share: what it owed, what it is paid of that, and why. */
function shareOf(debt: SplitDebt, line: SplitLine | null, reason: string): CardShare {
  const amountCents = line?.amountCents ?? 0
  const onStatement = debt.statementCents > 0
  // Before anything was paid this pay period, as the amount counts all of it.
  const owedCents = (onStatement ? debt.statementCents : debt.paydownCents) + (debt.sentCents ?? 0)
  return {
    accountId: debt.accountId,
    name: debt.name,
    amountCents,
    reason,
    aprBps: debt.aprBps,
    dueDate: debt.dueDate,
    owedCents,
    onStatement,
    leftCents: Math.max(0, owedCents - amountCents),
    interestSavedCents: line?.interestSavedCents ?? 0,
  }
}

/**
 * Every card and loan's share, in the order the money reaches them; empty for
 * a split with no debts recorded. One the split has a line for is told as it
 * stood when planned. One without a line owed nothing then, so it is told as
 * it stands `now`: a statement can arrive after the paycheck was planned.
 */
export function cardShares(split: PaycheckSplit, now: SplitDebt[]): CardShare[] {
  if (!split.debts) return []
  const lines = new Map(split.lines.map((line) => [line.accountId, line]))
  const planned = split.debts.filter((debt) => lines.has(debt.accountId))
  const ranked = payoffOrder(planned, split.payoffOrder)
  const unplanned = now.filter((debt) => !lines.has(debt.accountId))
  return inOrder([...planned, ...unplanned], split.payoffOrder)
    .map((debt) => {
      const line = lines.get(debt.accountId) ?? null
      const reason = line
        ? debtReason(debt, line.amountCents, split, ranked.indexOf(debt))
        : unplannedReason(debt)
      return shareOf(debt, line, reason)
    })
    .sort((a, b) => turn(a) - turn(b))
}
