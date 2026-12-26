import { describe, expect, it } from 'vitest'
import { savedBand } from '../../../../server/src/domain/retirement/projection'
import { exampleHorizon } from '../../test/horizon'
import { retirementOf } from '../../test/planning'
import { freeLater, futureOf, roughly, startsOf } from './future'

const { facts, projection } = retirementOf(
  { retirementCents: 9_500_000, foundMonthlyContributionCents: 20_000 },
  { birthYear: 1986 },
).plan
const { age, atAge, savingsAtRetirement } = projection!
const PLANNED = { atAge, extraMonthlyCents: 0 }

describe('freeLater', () => {
  it('is what the plan frees up, from the month its list is done', () => {
    const horizon = exampleHorizon()
    const { doneIn } = horizon.ahead!.plan
    expect(freeLater(horizon)).toEqual({
      monthlyCents: horizon.later!.monthlyCents,
      fromMonth: Math.max(...Object.values(doneIn).map(Number)),
    })
  })

  it('is null without a plan, or with a list that is never done', () => {
    const { ahead, ...horizon } = exampleHorizon()
    const never = { ...ahead!, plan: { ...ahead!.plan, doneIn: { cards: null } } }
    expect(freeLater(undefined)).toBeNull()
    expect(freeLater({ ...horizon, ahead: null })).toBeNull()
    expect(freeLater({ ...horizon, ahead, later: null })).toBeNull()
    expect(freeLater({ ...horizon, ahead: never })).toBeNull()
  })
})

describe('futureOf', () => {
  it('is the server’s own projection while nothing is tried', () => {
    const future = futureOf(facts, PLANNED, null)!
    expect(future.savings).toEqual(savingsAtRetirement)
    expect(future.income).toEqual({
      savings: projection!.income.savings,
      pension: projection!.income.pension,
    })
    expect(future.years[0]).toMatchObject({ age, mid: 9_500_000, alone: 9_500_000 })
    expect(future.years.at(-1)!.age).toBe(atAge)
  })

  it('adds the plan’s free money from the month it is free', () => {
    const free = { monthlyCents: 100_000, fromMonth: 30 }
    const { years, savings } = futureOf(facts, PLANNED, free)!
    // Two years in the list is not done yet.
    expect(years[2]!.mid).toBe(years[2]!.alone)
    const added = savedBand(100_000, (atAge - age) * 12 - 30, facts.assumptions)
    expect(savings.mid).toBe(savingsAtRetirement.mid + added.mid)
    expect(years.at(-1)!.alone).toBe(savingsAtRetirement.mid)
  })

  it('puts more in on top of what goes in already', () => {
    const more = futureOf(facts, { ...PLANNED, extraMonthlyCents: 10_000 }, null)!
    const entered = { ...facts.assumptions, monthlyContributionCents: 30_000 }
    const same = futureOf({ ...facts, assumptions: entered }, PLANNED, null)!
    expect(more.years).toEqual(same.years)
  })

  it('stops at the age tried, and pays less for it', () => {
    const early = futureOf(facts, { ...PLANNED, atAge: atAge - 5 }, null)!
    expect(early.years.at(-1)!.age).toBe(atAge - 5)
    expect(early.income.savings.mid).toBeLessThan(projection!.income.savings.mid)
  })

  it('still says pay is unknown when an amount is tried', () => {
    const unseen = { ...facts, pensions: [], paystubKnown: false }
    const tried = { ...PLANNED, extraMonthlyCents: 10_000 }
    expect(futureOf(unseen, tried, null)!.payrollUnknown).toBe(true)
  })

  it('is null without a birth year', () => {
    const assumptions = { ...facts.assumptions, birthYear: null }
    expect(futureOf({ ...facts, assumptions }, PLANNED, null)).toBeNull()
  })
})

describe('roughly', () => {
  it('claims no more than a projection can know', () => {
    expect([29_433_667, 1_234_567, 98_112, -98_112, 0].map(roughly)).toEqual([
      29_400_000, 1_230_000, 98_000, -98_000, 0,
    ])
  })
})

describe('startsOf', () => {
  it('compares starting now, in five years and in ten', () => {
    const starts = startsOf(facts, 10_000, 30)
    expect(starts.map(({ wait, putInCents }) => [wait, putInCents])).toEqual([
      [0, 3_600_000],
      [5, 3_000_000],
      [10, 2_400_000],
    ])
    expect(starts[0]!.putInCents + starts[0]!.grownCents).toBe(
      savedBand(10_000, 360, facts.assumptions).mid,
    )
  })

  it('leaves out a start with no years left after it', () => {
    expect(startsOf(facts, 10_000, 10).map((start) => start.wait)).toEqual([0, 5])
  })
})
