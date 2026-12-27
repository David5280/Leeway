// What the Retirement page draws, worked out in the browser as the owner
// tries an age or living on less, with the very functions the server uses
// (retirement/stopping.ts). Money they live without goes where the plan sends
// any spare dollar: to the cards and goals first, and to savings after. Pure.

import { freeAsLived } from '../../../../server/src/domain/horizon/later'
import {
  projectedAge,
  retirementPlan,
  type RetirementInput,
} from '../../../../server/src/domain/retirement/plan'
import type { Ending } from '../../../../server/src/domain/retirement/endings'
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
import { withFreed } from '../spending/freedMonth'

/** Every age the owner could stop at, for what they live on. */
export interface Stopping {
  /** What it is worked out from, living on less included. */
  facts: RetirementInput
  years: StopYear[]
  /** What they live on a month now, before any loan ends; null when Leeway cannot tell yet. */
  needMonthlyCents: number | null
  /** The first age that covers it in each case. */
  ages: CaseAges
}

/** What goes into savings when a month frees this much more. */
function goingInWith(horizon: Horizon | undefined, freedCents: number): GoingIn {
  if (!horizon?.ahead) return { extraMonthlyCents: freedCents, free: [] }
  const freed = withFreed(horizon, freedCents)
  const { facts, usual } = freed.ahead!
  const { now, usual: usualPlan } = outcomeOf(freed, AS_PLANNED).ahead!
  const paces = { facts, plan: now, usual: usual && { ...usual, plan: usualPlan } }
  return { extraMonthlyCents: 0, free: freeAsLived(paces) }
}

/** The same facts for someone spending this much less a month. */
const livingOnLess = (facts: RetirementInput, lessCents: number): RetirementInput => ({
  ...facts,
  usualMonthlySpendingCents:
    facts.usualMonthlySpendingCents && facts.usualMonthlySpendingCents - lessCents,
})

/** How a month would differ from now. */
export interface MonthChange {
  /** More that is free each month, for the cards and goals and then savings. */
  freedCents: number
  /** Less that is lived on; below 0 when it is more. */
  lessCents: number
}

/** The ages ahead when the owner lives on this much less a month, which frees the same. */
export const stoppingWith = (
  given: RetirementInput,
  horizon: Horizon | undefined,
  lessCents: number,
): Stopping | null => stoppingIf(given, horizon, { freedCents: lessCents, lessCents })

/** The ages ahead when every month changes this way. */
export function stoppingIf(
  given: RetirementInput,
  horizon: Horizon | undefined,
  { freedCents, lessCents }: MonthChange,
): Stopping | null {
  // An income the owner chose stays as they chose it, however they live now.
  const facts = livingOnLess(given, lessCents)
  const { projection } = retirementPlan(facts)
  if (!projection) return null
  const years = stopYears(facts, goingInWith(horizon, freedCents), LAST_STOP_AGE)
  return {
    facts,
    years,
    needMonthlyCents: projection.target?.nowMonthlyCents ?? null,
    ages: firstStop(years),
  }
}

/** The age the owner plans to stop at, or their age now once past it. */
export const plannedAgeOf = ({ facts, years }: Stopping): number =>
  projectedAge(years[0]!.age, facts.assumptions.retirementAge)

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

export function wholeWay({ facts, years }: Stopping, atAge: number): WholeWay {
  const place = years.findIndex((year) => year.age === atAge)
  const stop = years[place]!
  const after = spentDown(facts, stop)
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

/** The loans paid off by an age whose payments are part of what is lived on now. */
export const paidOffBy = ({ facts, years }: Stopping, age: number): Ending[] =>
  facts.endings.filter(
    ({ inSpending, inMonths }) => inSpending && inMonths <= (age - years[0]!.age) * 12,
  )
