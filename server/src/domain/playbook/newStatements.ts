// Whether a card's new statement has overtaken a kept paycheck split
// (keptPlans.ts). A bank can report a statement days after payday, once the
// split is kept, and the money is then promised to the wrong card: a statement
// that could be cleared whole, at no interest, would wait for the next
// paycheck. Such a split is planned again, but only while none of its card
// money has moved since it was made, so a plan the owner has begun to follow
// holds still.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { paidIntoBetween } from './progressFacts.js'
import type { PaycheckSplit, SplitDebt } from './split.js'
import { splitDebts } from './splitDebts.js'

/**
 * Whether any card has a statement the split did not plan for. A split kept
 * before statement dates were recorded is judged by the amount instead, which
 * only a new statement raises. Pure.
 */
export function billedSince(planned: SplitDebt[], now: SplitDebt[]): boolean {
  const before = new Map(planned.map((debt) => [debt.accountId, debt]))
  return now.some((debt) => {
    const was = before.get(debt.accountId)
    // A payment plan entered or taken off since changes what the statement needs.
    if (was && (was.laterCents ?? 0) !== (debt.laterCents ?? 0)) return true
    if (was?.statementDate === undefined) return debt.statementCents > (was?.statementCents ?? 0)
    return (debt.statementDate ?? '') > (was.statementDate ?? '')
  })
}

/** Whether the split kept for the pay period should be planned again for a new statement. */
export async function overtakenByStatement(
  db: Db,
  split: PaycheckSplit,
  period: { periodStart: IsoDate; nextPayday: IsoDate },
  today: IsoDate,
): Promise<boolean> {
  if (!split.debts) return false
  const { periodStart: start, nextPayday: end } = period
  const now = await splitDebts(db, start, end, today)
  if (!billedSince(split.debts, now)) return false
  const cards = now.map((debt) => debt.accountId)
  const sent = new Map(split.debts.map((debt) => [debt.accountId, debt.sentCents ?? 0]))
  const paid = await paidIntoBetween(db, cards, { start, end }, today)
  return [...paid].every(([accountId, cents]) => cents <= (sent.get(accountId) ?? 0))
}
