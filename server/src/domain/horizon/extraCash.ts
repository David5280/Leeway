// A job for cash the paycheck plan never saw, such as a refund or a gift since
// payday: more to the debt that costs most, then to the emergency fund and the
// goals still open, then to savings. Bills, essentials and fun money are set
// aside before it, so it never touches them. Pure.

import { daysBetween, type IsoDate } from '../../lib/dates.js'
import { LOW_RATE_BPS, THE_REST, type SplitDebt, type SplitFacts } from '../playbook/split.js'
import type { TrackedLine } from '../playbook/progress.js'
import type { Purse } from '../playbook/splitLine.js'
import type { CardPlan } from '../savings/planSettings.js'
import { NO_WORTH, resized, type Move } from './move.js'

/** Extra cash under this is left alone, as it is not worth a payment of its own. */
export const WORTH_MOVING_CENTS = 2_500
/**
 * This close to payday extra cash is left alone too: it may be the next
 * paycheck come early, and that one gets a plan of its own.
 */
export const NEXT_PAY_DAYS = 3

/** Why something the plan had nothing more for gets extra cash. */
const NO_OTHER_JOB = 'This money has no other job before payday.'

/** What is still to save up for: the emergency fund, then each open goal, first to last. */
export type SavingFacts = Pick<SplitFacts, 'emergency' | 'goals'>

interface ExtraFacts {
  today: IsoDate
  nextPayday: IsoDate
  /** The paycheck plan's lines; empty without a plan, when no cash is known to be extra. */
  lines: TrackedLine[]
  /** In the order the plan pays them. */
  debts: SplitDebt[]
  /** How the owner chose to pay their cards. */
  cardPlan: CardPlan
  saving: SavingFacts
}

/** A move with this much more in it from cash that had no job. */
function enlarged(move: Move, extraCents: number, debts: SplitDebt[]): Move {
  const larger = resized(move, move.amountCents + extraCents, debts)
  return { ...larger, extraCents }
}

/**
 * The debts where an extra dollar does the most: statements still free of
 * interest first, then those carried at a rate worth paying early, in the
 * order given. None when the owner's plan is to pay only what is due.
 */
function worthPaying({ debts, cardPlan }: ExtraFacts): SplitDebt[] {
  if (cardPlan === 'minimums') return []
  const free = debts.filter((debt) => debt.startsCharging && debt.aprBps !== null)
  const carried = debts.filter(
    (debt) => !debt.startsCharging && debt.paydownCents > 0 && (debt.aprBps ?? 0) >= LOW_RATE_BPS,
  )
  return [...free, ...carried]
}

/** Each thing still to save up for, with what it lacks beyond what checking already holds for it. */
function stillToSave({ saving: { emergency, goals }, lines }: ExtraFacts) {
  const heldFor = (goalId: string | null) =>
    lines
      .filter((line) => line.kind === 'set_aside' && line.goalId === goalId)
      .reduce((sum, line) => sum + Math.max(0, line.amountCents - line.doneCents), 0)
  const fund = {
    goalId: emergency.goalId,
    name: 'Emergency fund',
    remainingCents: emergency.shortCents,
  }
  return [fund, ...goals].map(({ goalId, name, remainingCents }) => ({
    goalId,
    name,
    needCents: remainingCents - (goalId ? heldFor(goalId) : 0),
  }))
}

/**
 * The moves with a job for the cash in `purse`: more to each debt worth paying
 * in turn, then to each goal still open, and the rest to savings. Leaves the
 * purse as it was when there is too little to move or payday is near.
 */
export function withExtra(moves: Move[], purse: Purse, facts: ExtraFacts): Move[] {
  const { lines, debts, today, nextPayday } = facts
  const planned = lines.length > 0 && daysBetween(today, nextPayday) > NEXT_PAY_DAYS
  if (!planned || purse.left < WORTH_MOVING_CENTS) return moves
  const jobs = [...moves]
  /** Adds to the move `mine` finds, or starts `fresh` when there is none. */
  const give = (extraCents: number, mine: (move: Move) => boolean, fresh: Move) => {
    if (extraCents === 0) return
    const at = jobs.findIndex(mine)
    if (at === -1) jobs.push(enlarged(fresh, extraCents, debts))
    else jobs[at] = enlarged(jobs[at]!, extraCents, debts)
  }
  for (const { accountId, name, dueDate, ...debt } of worthPaying(facts)) {
    const mine = (move: Move) => move.accountId === accountId
    const sent = jobs.find(mine)?.amountCents ?? 0
    const payable = debt.startsCharging ? debt.statementCents : debt.paydownCents
    const fresh = { ...NO_WORTH, kind: 'pay_debt', name, accountId, dueDate } as const
    give(purse.take(payable - sent), mine, { ...fresh, amountCents: 0, reason: NO_OTHER_JOB })
  }
  for (const { goalId, name, needCents } of stillToSave(facts)) {
    const mine = (move: Move) => move.kind === 'save' && move.name === name
    const sent = jobs.find(mine)?.amountCents ?? 0
    const fresh = { ...NO_WORTH, kind: 'save', name, goalId, amountCents: 0 } as const
    give(purse.take(needCents - sent), mine, { ...fresh, reason: NO_OTHER_JOB })
  }
  const { label: name, reason } = THE_REST
  const mine = (move: Move) => move.kind === 'save' && move.name === name
  give(purse.take(purse.left), mine, { ...NO_WORTH, kind: 'save', name, reason, amountCents: 0 })
  return jobs
}
