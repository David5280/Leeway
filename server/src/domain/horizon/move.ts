// One money move: what it is, what it is worth over a year, and the same move
// at another amount. Which moves to make today is moves.ts's call. Pure.

import type { IsoDate } from '../../lib/dates.js'
import { yearlyInterest } from '../idleCash.js'
import type { SplitDebt } from '../playbook/split.js'
import { CLEARS_STATEMENT, PART_OF_STATEMENT } from '../playbook/splitCards.js'

export type MoveKind = 'cover_overdraft' | 'pay_bill' | 'pay_debt' | 'save'

export interface Move {
  kind: MoveKind
  /** What the money goes to, as the app names it. */
  name: string
  /** The late bill it pays; null for any other move. */
  billId: string | null
  accountId: string | null
  goalId: string | null
  amountCents: number
  /** The part of it that cannot wait past payday. */
  mustCents: number
  /** The part of it the plan never saw, from cash that had no job. */
  extraCents: number
  dueDate: IsoDate | null
  late: boolean
  /** Why, in one short line. Never a date or an amount: the app formats those. */
  reason: string
  /** Whether it clears a statement that has cost no interest, and so keeps it that way. */
  keepsFree: boolean
  /**
   * About what it is worth over a year: the interest a debt would charge on
   * it, or what savings would earn on it (idleCash.ts). 0 for a bill, which
   * is only kept on time.
   */
  yearlyCents: number
}

/** The fields a move that only keeps things on time leaves empty. */
export const NO_WORTH = {
  billId: null,
  accountId: null,
  goalId: null,
  mustCents: 0,
  extraCents: 0,
  dueDate: null,
  late: false,
  keepsFree: false,
  yearlyCents: 0,
}

/** What paying this much toward a debt is worth, at the rate it charges or is about to. */
export function worthOf(
  debt: SplitDebt,
  amountCents: number,
): Pick<Move, 'keepsFree' | 'yearlyCents'> {
  const charges = debt.startsCharging === true || debt.paydownCents > 0
  return {
    keepsFree: debt.startsCharging === true && amountCents >= debt.statementCents,
    yearlyCents: charges ? Math.round((amountCents * (debt.aprBps ?? 0)) / 10_000) : 0,
  }
}

/** A move at another amount, with what that is worth. */
export function resized(move: Move, amountCents: number, debts: SplitDebt[]): Move {
  if (amountCents === move.amountCents) return move
  if (move.kind === 'save')
    return { ...move, amountCents, yearlyCents: yearlyInterest(amountCents) }
  const debt = debts.find((one) => one.accountId === move.accountId)
  const worth = debt && worthOf(debt, amountCents)
  // A statement it can no longer clear whole starts to charge after all, and one it now clears never does.
  const cleared = worth?.keepsFree ?? false
  const reason = cleared ? CLEARS_STATEMENT : PART_OF_STATEMENT
  return { ...move, amountCents, ...worth, ...(cleared !== move.keepsFree && { reason }) }
}
