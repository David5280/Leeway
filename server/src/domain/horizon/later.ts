// The far end of the Horizon: once the cards and every goal are done, what the
// same free money comes to by retirement if it is invested instead. Only the
// new money: what the owner has already is the retirement projection's
// (retirement/plan.ts), and a pension is beside both. Pure.
//
// It rests on putting the whole amount by every month until then, at the
// return and inflation the owner's retirement assumptions hold. So it is a
// range, never a promise, and every screen says what it rests on beside it.

import { atUsual, freeEvenly, type FreeMoney } from '../retirement/freeMoney.js'
import type { RetirementPlan } from '../retirement/plan.js'
import { couldStop, freedBy, type CouldStop, type FreeLater } from '../retirement/stopping.js'
import type { Band } from '../retirement/projection.js'
import type { Ahead } from './ahead.js'

/** The money free each month is invested once the list is done. */
export interface LaterFacts extends FreeMoney {
  /** The owner's age this year, and the age looked ahead to. */
  age: number
  atAge: number
  monthsToGo: number
  returnPercent: number
  inflationPercent: number
  /** What the savings the owner has now could come to by then. */
  alreadyBand: Band
}

/** What the far view is worked out from; null until the owner gives a birth year. */
export function laterFacts(
  { projection, assumptions }: Pick<RetirementPlan, 'projection' | 'assumptions'>,
  { monthlyCents, endings, costs }: FreeMoney,
): LaterFacts | null {
  if (!projection) return null
  const { returnPercent, inflationPercent } = assumptions
  return {
    monthlyCents,
    ...{ endings, costs },
    age: projection.age,
    atAge: projection.atAge,
    monthsToGo: projection.yearsToGo * 12,
    returnPercent,
    inflationPercent,
    alreadyBand: projection.savingsAtRetirement,
  }
}

/** The month everything on the owner's list is done; null when something never is. */
export function listDoneIn({ doneIn }: Pick<Ahead, 'doneIn'>): number | null {
  const months = Object.values(doneIn)
  return months.every((month) => month !== null) ? Math.max(0, ...months) : null
}

/**
 * The money free every month and when from: the plan's own once the list is
 * done, less a share of the yearly costs, and each payment that ends, once it
 * has and the list is done too.
 * None when the list never is.
 */
export function freeLater(free: FreeMoney, ahead: Pick<Ahead, 'doneIn'>): FreeLater[] {
  const done = listDoneIn(ahead)
  if (done === null) return []
  return [
    { monthlyCents: freeEvenly(free), fromMonth: done },
    ...free.endings.map((one) => ({
      monthlyCents: one.monthlyCents,
      fromMonth: Math.max(done, one.inMonths),
    })),
  ]
}

/** The months ahead as planned, and on what a usual month leaves (ahead.ts lookAtUsual). */
export interface BothPaces {
  facts: FreeMoney
  plan: Pick<Ahead, 'doneIn'>
  usual: { monthlyCents: number; plan: Pick<Ahead, 'doneIn'> | null } | null
}

/**
 * The free money that joins the savings for when work stops. What is lived on
 * then is read from usual spending, so what is put by is what a usual month
 * leaves: counting on the budgets for one and not the other would spend the
 * same dollar twice. The plan's while no usual month is known.
 */
export function freeAsLived({ facts, plan, usual }: BothPaces): FreeLater[] {
  if (!usual) return freeLater(facts, plan)
  return usual.plan ? freeLater(atUsual(facts, usual.monthlyCents), usual.plan) : []
}

/** When work could be a choice, with that money joining the savings once the list is done. */
export const couldStopWith = (
  { facts }: Pick<RetirementPlan, 'facts'>,
  ahead: BothPaces,
): CouldStop | null => couldStop(facts, { extraMonthlyCents: 0, free: freeAsLived(ahead) })

/** What the free money adds by retirement once the list is done; nothing when it never is. */
export function addedLater(facts: LaterFacts, ahead: Pick<Ahead, 'doneIn'>): Band {
  return freedBy(freeLater(facts, ahead), facts.monthsToGo, facts)
}
