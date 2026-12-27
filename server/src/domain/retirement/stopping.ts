// When work could become a choice: what stopping at each age would pay every
// month, the first age that covers what the owner lives on, and how long the
// savings would last from there. Everything is in today's dollars and in the
// same three cases as the projection (projection.ts), so it is a range of
// steady returns and never a promise. Pure.
//
// Two rules that differ from a plain projection:
// - A pension grows only with the years worked, so stopping early leaves it
//   smaller, and it still starts at its own age.
// - The money the owner's plan frees up once their cards and goals are done
//   joins the savings from that month on, and so does a loan's payment once
//   the loan has ended. What is lived on falls by that payment then too.

import {
  ageOf,
  laterPensionAgeOf,
  monthlyDraw,
  pensionIncome,
  pensionsAt,
  retirementPlan,
  savingsTo,
  targetIn,
  withMore,
  type RetirementInput,
  type RetirementPlan,
} from './plan.js'
import {
  addBands,
  caseReturns,
  drawnDown,
  mapBand,
  savedBand,
  type Band,
  type BandPoint,
  ZERO_BAND,
} from './projection.js'

/** The oldest age looked at for stopping, and the age savings should last to. */
export const LAST_STOP_AGE = 85
export const LAST_AGE = 95

/** Money saved every month from some month on. */
export interface FreeLater {
  monthlyCents: number
  /** Months from today until it is free. */
  fromMonth: number
}

/** What goes in besides what does now. */
export interface GoingIn {
  /** On top of it, every month from today. */
  extraMonthlyCents: number
  /** The plan's own free money once the list is done, and the payments that end. */
  free: FreeLater[]
}

/** One age the owner could stop at: the savings then, and what they could live on from then. */
export interface StopYear extends BandPoint {
  /** The middle case without the money freed later. */
  alone: number
  /** Each month: savings at the withdrawal rate, and the pensions started by then. */
  pays: { savings: Band; pension: Band }
  /** What they would live on a month by then; null when Leeway cannot tell. */
  needCents: number | null
}

/** What money freed later comes to after this many months, in each case. */
export const freedBy = (
  free: FreeLater[],
  months: number,
  assumptions: Parameters<typeof savedBand>[2],
): Band =>
  free
    .map((one) => savedBand(one.monthlyCents, months - one.fromMonth, assumptions))
    .reduce(addBands, ZERO_BAND)

/** Every age from now to `until`; none without a birth year. */
export function stopYears(input: RetirementInput, goingIn: GoingIn, until: number): StopYear[] {
  const age = ageOf(input)
  if (age === null) return []
  const { extraMonthlyCents, free } = goingIn
  const { assumptions } = input
  return savingsTo(withMore(input, extraMonthlyCents), age, until).map((alone, year) => {
    const savings = addBands(alone, freedBy(free, year * 12, assumptions))
    return {
      age: alone.age,
      ...savings,
      alone: alone.mid,
      pays: {
        savings: mapBand(savings, (cents) => monthlyDraw(cents, assumptions.withdrawalPercent)),
        pension: pensionIncome(pensionsAt(input, age, alone.age), alone.age),
      },
      needCents: targetIn(input, year)?.monthlyCents ?? null,
    }
  })
}

/** The middle case's income at an age, savings and pensions together. */
export const paysAt = ({ pays }: StopYear): number => pays.savings.mid + pays.pension.mid

/** An age in each case: low is slow markets, so the latest. Null when it never comes. */
export type CaseAges = Record<keyof Band, number | null>

/** The first age in each case whose income covers what is lived on. */
export function firstStop(years: StopYear[]): CaseAges {
  const first = (one: keyof Band) =>
    years.find(
      ({ pays, needCents }) =>
        needCents !== null && pays.savings[one] + pays.pension[one] >= needCents,
    )?.age ?? null
  return { low: first('low'), mid: first('mid'), high: first('high') }
}

/**
 * The savings from the year the owner stops to LAST_AGE, spending what they
 * live on now less the loans ended by each year: a pension pays its part from the age it starts, and the savings
 * the rest. The low case has slow markets before and after.
 */
export function spentDown(
  input: RetirementInput,
  { age: stop, low, mid, high }: StopYear,
): BandPoint[] {
  const { returnPercent, inflationPercent } = input.assumptions
  const returns = caseReturns(returnPercent)
  const now = ageOf(input)!
  const pensions = pensionsAt(input, now, stop)
  const points: BandPoint[] = [{ age: stop, low, mid, high }]
  for (let age = stop; age < LAST_AGE; age++) {
    const before = points.at(-1)!
    const pension = pensionIncome(pensions, age)
    const needCents = targetIn(input, age - now)?.monthlyCents ?? 0
    const after = (one: keyof Band) =>
      drawnDown(before[one], Math.max(0, needCents - pension[one]), {
        returnPercent: returns[one],
        inflationPercent,
      })
    points.push({ age: age + 1, low: after('low'), mid: after('mid'), high: after('high') })
  }
  return points
}

/** The age the savings are gone in each case; null when they last to LAST_AGE. */
export function goneBy(points: BandPoint[]): CaseAges {
  const gone = (one: keyof Band) => {
    const at = points.findIndex((point) => point[one] === 0)
    // Nothing left only in the very last year still lasted all the way.
    return at < 0 || at === points.length - 1 ? null : points[at]!.age
  }
  return { low: gone('low'), mid: gone('mid'), high: gone('high') }
}

/** The pensions still to start once the owner has stopped: from when, and how much in the middle case. */
export function pensionStillToCome(
  input: RetirementInput,
  stop: number,
): { age: number; monthlyCents: number } | null {
  const pensions = pensionsAt(input, ageOf(input), stop)
  const from = laterPensionAgeOf(pensions)
  if (from === null) return null
  const all = pensionIncome(pensions, from).mid
  return { age: from, monthlyCents: all - pensionIncome(pensions, stop).mid }
}

/** What Leeway cannot see that would bring the age closer. Social Security never is. */
export type Uncounted = 'payroll' | 'pension_benefit'

/** What is missing from a plan's figures; what pay puts in comes first, since it is the usual one. */
export function uncountedIn({
  projection,
  pensionsWithoutBenefit,
}: RetirementPlan): Uncounted | null {
  if (projection?.payrollUnknown) return 'payroll'
  return pensionsWithoutBenefit > 0 ? 'pension_benefit' : null
}

export interface CouldStop {
  /** What the owner lives on a month now, loans that end included, or the income they said they want. */
  needMonthlyCents: number
  /** The first age that covers it, by LAST_STOP_AGE. */
  ages: CaseAges
  uncounted: Uncounted | null
}

/** When work could become a choice; null without a birth year or anything to live on. */
export function couldStop(input: RetirementInput, goingIn: GoingIn): CouldStop | null {
  const plan = retirementPlan(input)
  if (!plan.projection?.target) return null
  const { nowMonthlyCents } = plan.projection.target
  return {
    needMonthlyCents: nowMonthlyCents,
    ages: firstStop(stopYears(input, goingIn, LAST_STOP_AGE)),
    uncounted: uncountedIn(plan),
  }
}
