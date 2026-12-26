// The way from today to the age the owner stops working, worked out in the
// browser as they try another age or a bigger amount, with the very functions
// the server used (retirement/plan.ts). Every figure is in today's dollars and
// a range: a promise is never made. Pure.

import { freeLater as freeOnce } from '../../../../server/src/domain/horizon/later'
import {
  projectedAge,
  retirementPlan,
  targetIn,
  type Projection,
  type RetirementInput,
} from '../../../../server/src/domain/retirement/plan'
import { savedBand } from '../../../../server/src/domain/retirement/projection'
import {
  pensionStillToCome,
  stopYears,
  type FreeLater,
  type StopYear,
} from '../../../../server/src/domain/retirement/stopping'
import type { Horizon } from '../outcome'

/** What the owner tries, where nothing is saved until they say so. */
export interface Tried {
  /** The age they stop working. */
  atAge: number
  /** Put in each month on top of what goes in now. */
  extraMonthlyCents: number
}

export interface Future {
  /** Every year of the way there, ending at the age tried. */
  years: StopYear[]
  /** What the savings pay each month from then on, and the pensions that have started. */
  income: StopYear['pays']
  /** A pension that starts only after the age tried. */
  laterPension: ReturnType<typeof pensionStillToCome>
  /** What the owner spends, less any loan ended by then, or the income they said they want; null when neither is known. */
  target: Projection['target']
  /** Nothing says what comes out of pay for retirement, so the true figure may well be higher. */
  payrollUnknown: boolean
}

/** What the plan and the loans that end free up later; nothing while the list is never done or there is no plan. */
export function freeLater(horizon: Horizon | undefined): FreeLater[] {
  if (!horizon?.ahead || !horizon.later) return []
  return freeOnce(horizon.later, horizon.ahead.plan)
}

/** Where an age and an amount lead; null until there is a birth year. */
export function futureOf(
  facts: RetirementInput,
  { atAge, extraMonthlyCents }: Tried,
  free: FreeLater[],
): Future | null {
  const { projection: now } = retirementPlan(facts)
  if (!now) return null
  const until = projectedAge(now.age, atAge)
  const years = stopYears(facts, { extraMonthlyCents, free }, until)
  return {
    years,
    income: years.at(-1)!.pays,
    laterPension: pensionStillToCome(facts, until),
    target: targetIn(facts, until - now.age),
    // As the facts have it: trying an amount says nothing about what pay puts in.
    payrollUnknown: now.payrollUnknown,
  }
}

/** What the same amount a month comes to when it starts now, or some years from now. */
export interface Start {
  /** Years waited before the first month. */
  wait: number
  /** Put in by the end, and what growth added to it, in the middle case. */
  putInCents: number
  grownCents: number
}

/** The waits compared, in years. */
const WAITS = [0, 5, 10]

/** What waiting costs: each start that leaves at least a year, soonest first. */
export function startsOf(facts: RetirementInput, monthlyCents: number, years: number): Start[] {
  return WAITS.filter((wait) => wait < years).map((wait) => {
    const months = (years - wait) * 12
    const putInCents = monthlyCents * months
    const { mid } = savedBand(monthlyCents, months, facts.assumptions)
    return { wait, putInCents, grownCents: mid - putInCents }
  })
}
