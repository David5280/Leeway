// What a raise could do, for how much of it is lived on. What is kept goes
// where any spare dollar does: the debts and goals first, then savings. What
// is lived on counts against the owner too, since a life that costs more
// takes more savings to keep up without work. Everything is at their usual
// pace, by the same look ahead as Debts and Retirement. Pure.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import type { RetirementInput } from '../../../../server/src/domain/retirement/plan'
import { monthsWith } from '../debts/levers'
import type { Horizon } from '../outcome'
import { paysAt, plannedAgeOf, stoppingIf } from '../retirement/stop'

/** Where the owner gets to one way of using a raise. */
export interface RaiseWay {
  id: 'none' | 'all' | 'some' | 'keep'
  /** Lived on each month out of the raise. */
  livedCents: number
  /** The month every debt is gone: 0 for none owed, null for never at this pace. */
  debtsGoneIn: number | null
  /** The age they plan to stop at. */
  atAge: number
  /** What savings and pensions could pay a month from then, in the middle case. */
  paysCents: number
  /** What life would cost a month by then. */
  needCents: number
  /** The first age work could be a choice; null when it is not in sight by 85. */
  workAge: number | null
}

export interface RaiseFacts {
  horizon: Horizon
  retirement: RetirementInput
}

/** One way; null while Leeway cannot tell what the owner lives on, or how old they are. */
function wayOf(
  { horizon, retirement }: RaiseFacts,
  id: RaiseWay['id'],
  { livedCents, keptCents }: { livedCents: number; keptCents: number },
): RaiseWay | null {
  const change = { freedCents: keptCents, lessCents: -livedCents }
  const stopping = stoppingIf(retirement, horizon, change)
  if (!horizon.ahead || !stopping) return null
  const atAge = plannedAgeOf(stopping)
  const then = stopping.years.find((year) => year.age === atAge)!
  if (then.needCents === null) return null
  return {
    ...{ id, livedCents, atAge },
    debtsGoneIn: monthsWith(horizon.ahead, keptCents)?.doneIn[CARDS] ?? null,
    paysCents: paysAt(then),
    needCents: then.needCents,
    workAge: stopping.ages.mid,
  }
}

/** Without the raise, then with it: living on all of it, on the part chosen, and on none. */
export function raiseWays(
  facts: RaiseFacts,
  raiseCents: number,
  livedCents: number,
): RaiseWay[] | null {
  const using = (id: RaiseWay['id'], lived: number) =>
    wayOf(facts, id, { livedCents: lived, keptCents: raiseCents - lived })
  const ways = [
    wayOf(facts, 'none', { livedCents: 0, keptCents: 0 }),
    using('all', raiseCents),
    // At either end, the part chosen is one of the other two.
    ...(livedCents > 0 && livedCents < raiseCents ? [using('some', livedCents)] : []),
    using('keep', 0),
  ].filter((way) => way !== null)
  return ways.length > 0 ? ways : null
}

/** The way the owner chose, among those drawn. */
export const chosenOf = (ways: RaiseWay[], livedCents: number): RaiseWay =>
  ways.find((way) => way.id !== 'none' && way.livedCents === livedCents)!

/** The share of what life would cost that is covered: 1 for all of it, never more. */
export const coveredShare = ({ paysCents, needCents }: RaiseWay): number =>
  Math.min(1, paysCents / needCents)
