// What a raise could do, for how much of it is lived on. What is kept goes to
// the debts and goals first, then savings. What is lived on counts against
// the owner too, since a life that costs more takes more savings to keep up
// without work. Everything is at their usual pace (changedMonth.ts). The
// server and the web app both work it out here. Pure.

import { projectedAge, type RetirementInput } from '../retirement/plan.js'
import { firstStop, paysAt } from '../retirement/stopping.js'
import { CARDS } from './ahead.js'
import { monthsWith, stopYearsIf, type MonthsAhead } from './changedMonth.js'

/** Where the owner gets to one way of using a raise. */
export interface RaiseWay {
  /** No raise, all of it lived on, some of it, or all of it kept. */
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
  ahead: MonthsAhead
  retirement: RetirementInput
}

/** One way; null while Leeway cannot tell what the owner lives on, or how old they are. */
function wayOf(
  { ahead, retirement }: RaiseFacts,
  id: RaiseWay['id'],
  { livedCents, keptCents }: { livedCents: number; keptCents: number },
): RaiseWay | null {
  const years = stopYearsIf(retirement, ahead, { freedCents: keptCents, lessCents: -livedCents })
  if (years.length === 0) return null
  const atAge = projectedAge(years[0]!.age, retirement.assumptions.retirementAge)
  const then = years.find((year) => year.age === atAge)!
  if (then.needCents === null) return null
  return {
    ...{ id, livedCents, atAge },
    debtsGoneIn: monthsWith(ahead, keptCents)?.doneIn[CARDS] ?? null,
    paysCents: paysAt(then),
    needCents: then.needCents,
    workAge: firstStop(years).mid,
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

/** The share of what life would cost that is covered: 1 for all of it, never more. */
export const coveredShare = ({ paysCents, needCents }: RaiseWay): number =>
  Math.min(1, paysCents / needCents)
