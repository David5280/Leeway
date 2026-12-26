// The far end of the Horizon: once the cards and every goal are done, what the
// same free money comes to by retirement if it is invested instead. Only the
// new money: what the owner has already is the retirement projection's
// (retirement/plan.ts), and a pension is beside both. Pure.
//
// It rests on putting the whole amount by every month until then, at the
// return and inflation the owner's retirement assumptions hold. So it is a
// range, never a promise, and every screen says what it rests on beside it.

import type { Ending } from '../retirement/endings.js'
import type { RetirementPlan } from '../retirement/plan.js'
import { couldStop, freedBy, type CouldStop, type FreeLater } from '../retirement/stopping.js'
import type { Band } from '../retirement/projection.js'
import type { Ahead } from './ahead.js'

export interface LaterFacts {
  /** Free each month, invested once the list is done. */
  monthlyCents: number
  /** Payments that end, free from then on as well (retirement/endings.ts). */
  endings: Pick<Ending, 'monthlyCents' | 'inMonths'>[]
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
  { facts, projection, assumptions }: Pick<RetirementPlan, 'facts' | 'projection' | 'assumptions'>,
  monthlyCents: number,
): LaterFacts | null {
  if (!projection) return null
  const { returnPercent, inflationPercent } = assumptions
  return {
    monthlyCents,
    endings: facts.endings.map(({ monthlyCents: cents, inMonths }) => ({
      monthlyCents: cents,
      inMonths,
    })),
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
 * done, and each payment that ends, once it has and the list is done too.
 * None when the list never is.
 */
export function freeLater(
  { monthlyCents, endings }: Pick<LaterFacts, 'monthlyCents' | 'endings'>,
  ahead: Pick<Ahead, 'doneIn'>,
): FreeLater[] {
  const done = listDoneIn(ahead)
  if (done === null) return []
  return [
    { monthlyCents, fromMonth: done },
    ...endings.map((one) => ({
      monthlyCents: one.monthlyCents,
      fromMonth: Math.max(done, one.inMonths),
    })),
  ]
}

/** When work could be a choice, with the free money joining the savings once the list is done. */
export function couldStopWith(
  { facts }: Pick<RetirementPlan, 'facts'>,
  later: Pick<LaterFacts, 'monthlyCents' | 'endings'>,
  ahead: Pick<Ahead, 'doneIn'>,
): CouldStop | null {
  return couldStop(facts, { extraMonthlyCents: 0, free: freeLater(later, ahead) })
}

/** What the free money adds by retirement once the list is done; nothing when it never is. */
export function addedLater(facts: LaterFacts, ahead: Pick<Ahead, 'doneIn'>): Band {
  return freedBy(freeLater(facts, ahead), facts.monthsToGo, facts)
}
