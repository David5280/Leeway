// What the Retirement page draws, worked out in the browser as the owner
// tries an age or living on less, with the very functions the server uses
// (retirement/stopping.ts). Money they live without goes where the plan sends
// any spare dollar: to the cards and goals first, and to savings after. Pure.

import { freeLater } from '../../../../server/src/domain/horizon/later'
import {
  projectedAge,
  retirementPlan,
  type RetirementInput,
} from '../../../../server/src/domain/retirement/plan'
import {
  firstStop,
  goneBy,
  LAST_STOP_AGE,
  pensionStillToCome,
  spentDown,
  stopYears,
  type CaseAges,
  type GoingIn,
  type StopYear,
} from '../../../../server/src/domain/retirement/stopping'
import type { BandPoint } from '../../../../server/src/domain/retirement/projection'
import { AS_PLANNED, outcomeOf, type Horizon } from '../outcome'
import { withFreed } from '../spending/trim'

/** Every age the owner could stop at, for what they live on. */
export interface Stopping {
  years: StopYear[]
  /** What they live on a month once stopped; null when Leeway cannot tell yet. */
  needMonthlyCents: number | null
  /** The first age that covers it in each case. */
  ages: CaseAges
}

/** What goes into savings when this much less is spent every month. */
function goingInWith(horizon: Horizon | undefined, lessCents: number): GoingIn {
  if (!horizon?.ahead || !horizon.later) return { extraMonthlyCents: lessCents, free: null }
  const freed = withFreed(horizon, lessCents)
  const { now } = outcomeOf(freed, AS_PLANNED).ahead!
  return { extraMonthlyCents: 0, free: freeLater(freed.later!.monthlyCents, now) }
}

const NEVER: CaseAges = { low: null, mid: null, high: null }

/** The ages ahead when the owner lives on this much less a month. */
export function stoppingWith(
  facts: RetirementInput,
  horizon: Horizon | undefined,
  lessCents: number,
): Stopping | null {
  const { projection } = retirementPlan(facts)
  if (!projection) return null
  const { target } = projection
  const years = stopYears(facts, goingInWith(horizon, lessCents), LAST_STOP_AGE)
  if (!target) return { years, needMonthlyCents: null, ages: NEVER }
  // An income the owner chose stays as they chose it, however they live now.
  const saved = target.source === 'spending' ? lessCents : 0
  const needMonthlyCents = target.monthlyCents - saved
  return { years, needMonthlyCents, ages: firstStop(years, needMonthlyCents) }
}

/** The age the owner plans to stop at, or their age now once past it. */
export const plannedAgeOf = ({ assumptions }: RetirementInput, { years }: Stopping): number =>
  projectedAge(years[0]!.age, assumptions.retirementAge)

/** Living on this much less a month, tried for the owner. */
const TRIES_CENTS = [25_000, 50_000, 100_000]

/** Each amount tried, up to what could be done without, with the ages it leads to. */
export const triesOf = (
  facts: RetirementInput,
  horizon: Horizon | undefined,
  mostCents: number,
): { lessCents: number; stopping: Stopping }[] =>
  TRIES_CENTS.filter((cents) => cents <= mostCents).map((lessCents) => ({
    lessCents,
    stopping: stoppingWith(facts, horizon, lessCents)!,
  }))

/** The most that living on less tries: never more than a share nobody could follow. */
const MOST_LESS = { cents: 150_000, share: 0.4, step: 2_500 } as const

export const mostLess = (needMonthlyCents: number): number =>
  Math.floor(Math.min(MOST_LESS.cents, needMonthlyCents * MOST_LESS.share) / MOST_LESS.step) *
  MOST_LESS.step

/** The whole way for one age: what is saved until then, and what is left each year after. */
export interface WholeWay {
  stop: StopYear
  until: BandPoint[]
  after: BandPoint[]
  /** The age the savings are gone in each case; null when they last. */
  gone: CaseAges
  pensionLater: ReturnType<typeof pensionStillToCome>
}

export function wholeWay(
  facts: RetirementInput,
  { years, needMonthlyCents }: Stopping,
  atAge: number,
): WholeWay {
  const place = years.findIndex((year) => year.age === atAge)
  const stop = years[place]!
  const after = spentDown(facts, stop, needMonthlyCents ?? 0)
  return {
    stop,
    until: years.slice(0, place + 1),
    after,
    gone: goneBy(after),
    pensionLater: pensionStillToCome(facts, atAge),
  }
}

/** The middle case's income at an age, savings and pensions together. */
export const paysAt = ({ pays }: StopYear): number => pays.savings.mid + pays.pension.mid

/** Room past the age that covers it, or past the plan, so what comes after shows too. */
const PAST_ANSWER = 6

/** The oldest age the first picture reaches. */
export function farthestAge({ years, ages }: Stopping, plannedAge: number): number {
  const answer = ages.low ?? ages.mid
  if (answer === null) return Math.max(LAST_STOP_AGE, years[0]!.age)
  const now = years[0]!.age
  // Someone past the oldest age looked at still has today to see.
  if (now >= LAST_STOP_AGE) return now
  return Math.min(LAST_STOP_AGE, Math.max(now + PAST_ANSWER, answer + 1, plannedAge + 1))
}
