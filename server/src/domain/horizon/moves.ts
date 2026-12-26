// Today's money moves, best first: what is left of the paycheck plan to send
// from checking, held to the cash that is really there. The first one is what
// Home leads with. Pure. Leeway only suggests: it never moves money.
//
// The order:
//   1. bring an overdrawn account back to zero;
//   2. anything late, then a payment due within URGENT_DAYS, so no fee is added;
//   3. a statement still free of interest that can be cleared whole;
//   4. the rest in the plan's own order (playbook/split.ts): the costliest debt,
//      the emergency fund, goals, then saving or investing.
//
// What cannot wait (an overdraft, a late bill, a minimum due before payday) is
// always a move in full. Bills not due yet, essentials and set-asides are kept
// back next, so a move never takes the money for them. The rest of each move
// comes out of the cash still there, so the last moves shrink first.

import { daysBetween, type IsoDate } from '../../lib/dates.js'
import type { CashFlow } from '../cashFlow.js'
import { yearlyInterest } from '../idleCash.js'
import { planHolds } from '../playbook/planHold.js'
import type { TrackedLine } from '../playbook/progress.js'
import type { SplitDebt, SplitKind } from '../playbook/split.js'
import { PART_OF_STATEMENT } from '../playbook/splitCards.js'
import { Purse } from '../playbook/splitLine.js'

/** A payment due within this many days goes ahead of a move that only earns more. */
export const URGENT_DAYS = 3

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

export interface MovesToday {
  moves: Move[]
  /** Kept in checking until payday: bills not late yet, new card charges to cover, essentials and set-asides. */
  keptCents: number
  /** Fun money left until payday once every move is made. */
  funLeftCents: number
  /** Cash the plan gives no job, such as money that came in since payday. */
  unplannedCents: number
  /** How far what cannot wait and what is kept outrun the cash; 0 when they fit or the cash is unknown. */
  shortCents: number
}

export interface MoveFacts {
  today: IsoDate
  /** The paycheck plan's lines and how far each has got; empty without a plan. */
  lines: TrackedLine[]
  debts: SplitDebt[]
  flow: Pick<
    CashFlow,
    'cashKnown' | 'cashCents' | 'overdraftCents' | 'billsDue' | 'cardChargesCents'
  >
}

/** The fields a move that only keeps things on time leaves empty. */
const NO_WORTH = {
  billId: null,
  accountId: null,
  goalId: null,
  mustCents: 0,
  dueDate: null,
  late: false,
  keepsFree: false,
  yearlyCents: 0,
}

/** What paying this much toward a debt is worth, at the rate it charges or is about to. */
function worthOf(debt: SplitDebt, amountCents: number): Pick<Move, 'keepsFree' | 'yearlyCents'> {
  const charges = debt.startsCharging === true || debt.paydownCents > 0
  return {
    keepsFree: debt.startsCharging === true && amountCents >= debt.statementCents,
    yearlyCents: charges ? Math.round((amountCents * (debt.aprBps ?? 0)) / 10_000) : 0,
  }
}

/** The overdraft, and every bill already late. */
function lateMoves({ flow }: MoveFacts): Move[] {
  const overdraft: Move = {
    ...NO_WORTH,
    kind: 'cover_overdraft',
    name: 'Checking',
    amountCents: flow.overdraftCents,
    mustCents: flow.overdraftCents,
    late: true,
    reason: 'An account below zero can be charged a fee until it is back above it.',
  }
  const bills = flow.billsDue
    .filter((bill) => bill.overdue && !bill.accountId)
    .map(({ billId, name, amountCents, dueDate }): Move => {
      const reason = 'It is past due, so pay it before anything else.'
      const what = { billId, name, amountCents, mustCents: amountCents, dueDate, reason }
      return { ...NO_WORTH, ...what, kind: 'pay_bill', late: true }
    })
  return flow.overdraftCents > 0 ? [overdraft, ...bills] : bills
}

/** What a line of the plan still needs from checking, beyond a minimum already among the bills. */
const heldFor = (line: TrackedLine, { flow }: MoveFacts): number =>
  planHolds([line], flow.billsDue)[0]?.amountCents ?? 0

/** The debts in the order the plan pays them; one it has no line for, new since, comes last. */
function inPlanOrder({ debts, lines }: MoveFacts): SplitDebt[] {
  const planned = lines.map((line) => line.accountId)
  const place = ({ accountId }: SplitDebt) =>
    planned.includes(accountId) ? planned.indexOf(accountId) : planned.length
  return [...debts].sort((a, b) => place(a) - place(b))
}

/** Each card or loan still to pay: any minimum due before payday, and what the plan adds. */
function debtMoves(facts: MoveFacts): Move[] {
  return inPlanOrder(facts).flatMap((debt): Move[] => {
    const { accountId } = debt
    const due = facts.flow.billsDue.find((bill) => bill.accountId === accountId)
    const line = facts.lines.find((one) => one.accountId === accountId)
    const amountCents = (due?.amountCents ?? 0) + (line ? heldFor(line, facts) : 0)
    if (amountCents === 0) return []
    const move: Move = {
      kind: 'pay_debt',
      name: debt.name,
      billId: null,
      accountId,
      goalId: null,
      amountCents,
      mustCents: due?.amountCents ?? 0,
      dueDate: due?.dueDate ?? debt.dueDate,
      late: due?.overdue ?? false,
      reason: line?.reason ?? "The minimum due before payday, so there's no late fee.",
      ...worthOf(debt, amountCents),
    }
    return [move]
  })
}

/** What the plan still puts by: the emergency fund, goals, and saving or investing. */
function savingMoves(facts: MoveFacts): Move[] {
  return facts.lines
    .filter((line) => line.kind !== 'debt')
    .flatMap((line): Move[] => {
      const amountCents = heldFor(line, facts)
      if (amountCents === 0) return []
      const { label: name, goalId, reason } = line
      const yearlyCents = yearlyInterest(amountCents)
      return [{ ...NO_WORTH, kind: 'save', name, goalId, reason, amountCents, yearlyCents }]
    })
}

/** Where a move stands in the order at the top of this file; ties keep the plan's own order. */
function rank(move: Move, today: IsoDate): number {
  if (move.kind === 'cover_overdraft') return 0
  if (move.late) return 1
  if (move.dueDate !== null && daysBetween(today, move.dueDate) <= URGENT_DAYS) return 2
  return move.keepsFree ? 3 : 4
}

/** What the plan's lines of these kinds still leave, never below zero. */
const leftOf = (lines: TrackedLine[], ...kinds: SplitKind[]): number =>
  lines
    .filter((line) => kinds.includes(line.kind))
    .reduce((sum, line) => sum + Math.max(0, line.amountCents - line.doneCents), 0)

/** A move at a smaller amount, with what that is worth. */
function resized(move: Move, amountCents: number, debts: SplitDebt[]): Move {
  if (amountCents === move.amountCents) return move
  if (move.kind === 'save')
    return { ...move, amountCents, yearlyCents: yearlyInterest(amountCents) }
  const debt = debts.find((one) => one.accountId === move.accountId)
  const worth = debt && worthOf(debt, amountCents)
  // A statement it can no longer clear whole starts to charge after all.
  const reason = move.keepsFree && !worth?.keepsFree ? PART_OF_STATEMENT : move.reason
  return { ...move, amountCents, reason, ...worth }
}

/** What stays in checking until payday, whatever is moved. */
function keptInChecking({ flow, lines }: MoveFacts): number {
  const billsCents = flow.billsDue
    .filter((bill) => !bill.overdue && !bill.accountId)
    .reduce((sum, bill) => sum + bill.amountCents, 0)
  return billsCents + flow.cardChargesCents + leftOf(lines, 'essentials', 'set_aside')
}

/** Today's moves, best first; see the top of this file. */
export function movesToday(facts: MoveFacts): MovesToday {
  const { flow, lines, debts, today } = facts
  const wanted = [...lateMoves(facts), ...debtMoves(facts), ...savingMoves(facts)]
    // Sorting keeps the order of moves that rank the same.
    .sort((a, b) => rank(a, today) - rank(b, today))
  const keptCents = keptInChecking(facts)
  const funCents = leftOf(lines, 'fun')
  if (!flow.cashKnown) {
    return { moves: wanted, keptCents, funLeftCents: funCents, unplannedCents: 0, shortCents: 0 }
  }
  const mustCents = wanted.reduce((sum, move) => sum + move.mustCents, 0)
  const left = flow.cashCents - keptCents - mustCents
  const purse = new Purse(Math.max(0, left))
  const moves = wanted
    .map((move) => {
      const extra = purse.take(move.amountCents - move.mustCents)
      return resized(move, move.mustCents + extra, debts)
    })
    .filter((move) => move.amountCents > 0)
  const funLeftCents = purse.take(funCents)
  return {
    moves,
    keptCents,
    funLeftCents,
    unplannedCents: purse.left,
    shortCents: Math.max(0, -left),
  }
}
