// A job for cash the paycheck plan never saw, such as a refund or a gift since
// payday: more to the debt that costs most, then to savings. Bills, essentials
// and fun money are set aside before it, so it never touches them. Pure.

import { daysBetween, type IsoDate } from '../../lib/dates.js'
import { LOW_RATE_BPS, type SplitDebt, type SplitLine } from '../playbook/split.js'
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

/** Why a debt the plan had nothing more for gets extra cash. */
const NO_OTHER_JOB = 'This money has no other job before payday.'

interface ExtraFacts {
  today: IsoDate
  nextPayday: IsoDate
  /** The paycheck plan's lines; empty without a plan, when no cash is known to be extra. */
  lines: SplitLine[]
  /** In the order the plan pays them. */
  debts: SplitDebt[]
  /** How the owner chose to pay their cards. */
  cardPlan: CardPlan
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

/**
 * The moves with a job for the cash in `purse`: more to each debt worth paying
 * in turn, then to savings. Leaves in the purse what finds no job.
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
  const saving = lines.find((line) => line.kind === 'savings')
  if (saving) {
    const { label: name, reason } = saving
    const mine = (move: Move) => move.kind === 'save' && move.name === name
    give(purse.take(purse.left), mine, { ...NO_WORTH, kind: 'save', name, reason, amountCents: 0 })
  }
  return jobs
}
