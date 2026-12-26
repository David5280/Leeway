// The way from today to the age the owner stops working, worked out in the
// browser as they try another age or a bigger amount, with the very functions
// the server used (retirement/plan.ts). Every figure is in today's dollars and
// a range: a promise is never made. Pure.

import { listDoneIn } from '../../../../server/src/domain/horizon/later'
import {
  monthlyDraw,
  retirementPlan,
  type Projection,
  type RetirementInput,
} from '../../../../server/src/domain/retirement/plan'
import { savedBand, type Band } from '../../../../server/src/domain/retirement/projection'
import type { Horizon } from '../outcome'

/** What the owner tries, where nothing is saved until they say so. */
export interface Tried {
  /** The age they stop working. */
  atAge: number
  /** Put in each month on top of what goes in now. */
  extraMonthlyCents: number
}

/** The plan's free money, invested once the cards and every goal are done. */
export interface FreeLater {
  monthlyCents: number
  /** Months from today until it is free. */
  fromMonth: number
}

/** One year of the way there. */
export interface FutureYear extends Band {
  age: number
  /** The middle case without the plan's free money: what is saved now, and what goes in. */
  alone: number
}

export interface Future {
  years: FutureYear[]
  /** Savings at the age tried. */
  savings: Band
  /** What they pay each month from then on, and the pensions that have started. */
  income: { savings: Band; pension: Band }
  /** What the owner spends now, or the income they said they want; null when neither is known. */
  target: Projection['target']
  /** Nothing says what comes out of pay for retirement, so the true figure may well be higher. */
  payrollUnknown: boolean
}

/** What the plan frees up later; null when its list is never done or there is no plan. */
export function freeLater(horizon: Horizon | undefined): FreeLater | null {
  if (!horizon?.ahead || !horizon.later) return null
  const fromMonth = listDoneIn(horizon.ahead.plan)
  return fromMonth === null ? null : { monthlyCents: horizon.later.monthlyCents, fromMonth }
}

/** The projection for what the owner tries, on top of what `now` has going in each month. */
function projectionFor(facts: RetirementInput, now: Projection, tried: Tried): Projection {
  const assumptions = {
    ...facts.assumptions,
    retirementAge: tried.atAge,
    monthlyContributionCents: now.contribution.monthlyCents + tried.extraMonthlyCents,
  }
  return retirementPlan({ ...facts, assumptions }).projection!
}

const plus = (a: Band, b: Band): Band => ({
  low: a.low + b.low,
  mid: a.mid + b.mid,
  high: a.high + b.high,
})

/** Where an age and an amount lead; null until there is a birth year. */
export function futureOf(
  facts: RetirementInput,
  tried: Tried,
  free: FreeLater | null,
): Future | null {
  const { projection: now } = retirementPlan(facts)
  if (!now) return null
  const projection = projectionFor(facts, now, tried)
  const freed = (year: number): Band =>
    savedBand(free?.monthlyCents ?? 0, year * 12 - (free?.fromMonth ?? 0), facts.assumptions)
  const years = projection.band.map(({ age, ...alone }, year) => ({
    age,
    ...plus(alone, freed(year)),
    alone: alone.mid,
  }))
  const { low, mid, high } = years.at(-1)!
  const draw = (cents: number) => monthlyDraw(cents, facts.assumptions.withdrawalPercent)
  return {
    years,
    savings: { low, mid, high },
    income: {
      savings: { low: draw(low), mid: draw(mid), high: draw(high) },
      pension: projection.income.pension,
    },
    target: now.target,
    // As the facts have it: trying an amount says nothing about what pay puts in.
    payrollUnknown: now.payrollUnknown,
  }
}

/** To the nearest $1,000 from $100,000 up, $100 from $10,000 up, and $10 below that. */
export function roughly(cents: number): number {
  const size = Math.abs(cents)
  if (size >= 10_000_000) return Math.round(cents / 100_000) * 100_000
  if (size >= 1_000_000) return Math.round(cents / 10_000) * 10_000
  return Math.round(cents / 1_000) * 1_000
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
