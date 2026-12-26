// Card statements that cost no interest yet, are not paid whole today, and that
// a paycheck still to come can finish before they are due. Leaving one until
// then costs nothing, so the money today does more on a debt that already
// charges. Works from the paychecks ahead (stretches.ts), and like them it is
// an estimate. Pure, so the app works it out again as the owner decides.

import type { IsoDate } from '../../lib/dates.js'
import { debtsAfter } from '../playbook/debtsAfter.js'
import type { AheadFacts } from './ahead.js'
import type { Stretch } from './stretches.js'

/** A statement to finish from a later paycheck. */
export interface LaterFinish {
  accountId: string
  name: string
  /** What is left of it once today's payment is in. */
  leftCents: number
  /** The payday that has enough for the last of it. */
  payday: IsoDate
  /** The day it has to be paid by to stay free of interest. */
  dueDate: IsoDate
}

/** What a stretch already holds for a card's minimum, up to the statement's due date. */
const minimumIn = (stretch: Stretch, accountId: string, dueDate: IsoDate): number =>
  stretch.due
    .filter((item) => item.accountId === accountId && item.date <= dueDate)
    .reduce((sum, item) => sum + item.amountCents, 0)

/**
 * The first payday by which the paychecks before the due date cover what is
 * left, and what each of them is left with; null when they never do.
 */
function finishFrom(
  { accountId, leftCents, dueDate }: Omit<LaterFinish, 'payday'>,
  stretches: Stretch[],
  spareCents: number[],
): { payday: IsoDate; spareCents: number[] } | null {
  const spares = [...spareCents]
  let needCents = leftCents
  for (const [index, stretch] of stretches.entries()) {
    // A paycheck on the due date itself is too late to count on.
    if (!stretch.paid || stretch.from >= dueDate) continue
    const minimumCents = minimumIn(stretch, accountId, dueDate)
    const paidCents = Math.min(needCents, Math.max(0, spares[index]! + minimumCents))
    spares[index]! -= Math.max(0, paidCents - minimumCents)
    needCents -= paidCents
    if (needCents === 0) return { payday: stretch.from, spareCents: spares }
  }
  return null
}

/** The statements a later paycheck can finish, the soonest due first, no dollar counted twice. */
export function laterFinishes(
  { debts, payoffOrder }: Pick<AheadFacts, 'debts' | 'payoffOrder'>,
  toCardsCents: number,
  stretches: Stretch[],
  spareCents: number[],
): LaterFinish[] {
  const after = debtsAfter(debts, toCardsCents, payoffOrder)
  const open = debts.flatMap(({ accountId, name, dueDate, startsCharging }, index) => {
    const leftCents = after[index]!.statementCents
    return startsCharging && dueDate && leftCents > 0
      ? [{ accountId, name, leftCents, dueDate }]
      : []
  })
  let spares = spareCents
  return open
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .flatMap((statement): LaterFinish[] => {
      const finish = finishFrom(statement, stretches, spares)
      if (!finish) return []
      spares = finish.spareCents
      return [{ ...statement, payday: finish.payday }]
    })
}
