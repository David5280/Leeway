// When work could be a choice, and how long savings last after it
// (retirement/stopping.ts). Every amount is made up.

import { describe, expect, it } from 'vitest'
import type { RetirementInput } from '../src/domain/retirement/plan.js'
import { drawnDown } from '../src/domain/retirement/projection.js'
import {
  couldStop,
  firstStop,
  goneBy,
  LAST_AGE,
  LAST_STOP_AGE,
  pensionStillToCome,
  spentDown,
  stopYears,
} from '../src/domain/retirement/stopping.js'
import {
  couldStopWith,
  freeAsLived,
  freeLater,
  type BothPaces,
} from '../src/domain/horizon/later.js'
import { pension, retirement } from './fixtures/profile.js'

const NOTHING_MORE = { extraMonthlyCents: 0, free: [] }

/** An owner of 40 with savings of $100,000, $500 a month going in and $4,000 lived on. */
const factsOf = (
  fields: Partial<RetirementInput> = {},
  assumptions: Partial<RetirementInput['assumptions']> = {},
): RetirementInput =>
  retirement(
    {
      retirementCents: 10_000_000,
      foundMonthlyContributionCents: 50_000,
      usualMonthlySpendingCents: 400_000,
      pensions: [],
      paystubKnown: true,
      ...fields,
    },
    { birthYear: 1986, retirementAge: 65, ...assumptions },
  ).facts

const yearAt = (facts: RetirementInput, age: number, goingIn = NOTHING_MORE) =>
  stopYears(facts, goingIn, LAST_STOP_AGE).find((year) => year.age === age)!

describe('drawnDown', () => {
  const FLAT = { returnPercent: 2.5, inflationPercent: 2.5 }

  it('takes a year of spending out, and never goes below zero', () => {
    expect(drawnDown(1_000_000, 50_000, FLAT)).toBe(400_000)
    expect(drawnDown(400_000, 50_000, FLAT)).toBe(0)
  })

  it('earns on what is still there', () => {
    const left = drawnDown(1_000_000, 50_000, { returnPercent: 6, inflationPercent: 2.5 })
    expect(left).toBeGreaterThan(400_000)
    expect(left).toBeLessThan(440_000)
  })
})

describe('stopYears', () => {
  it('is the projection itself at the planned age', () => {
    const { projection, facts } = retirement(
      { retirementCents: 10_000_000 },
      { birthYear: 1986, retirementAge: 65 },
    )
    const year = yearAt(facts, 65)
    expect(year).toMatchObject(projection!.savingsAtRetirement)
    expect(year.pays).toEqual({
      savings: projection!.income.savings,
      pension: projection!.income.pension,
    })
  })

  it('adds what more goes in, and the free money once the list is done', () => {
    const facts = factsOf()
    const more = yearAt(facts, 45, { extraMonthlyCents: 10_000, free: [] })
    expect(more.mid).toBeGreaterThan(yearAt(facts, 45).mid + 600_000)
    const goingIn = { extraMonthlyCents: 0, free: [{ monthlyCents: 10_000, fromMonth: 24 }] }
    const years = stopYears(facts, goingIn, 45)
    expect(years.map(({ mid, alone }) => mid > alone)).toEqual([
      ...[false, false, false],
      ...[true, true, true],
    ])
  })

  it('counts a pension from its own age, for the years worked', () => {
    const formula = pension({
      salaryBasisMonthlyCents: 500_000,
      multiplierPercent: 2,
      serviceYears: 10,
      benefitAge: 60,
    })
    const facts = factsOf({ pensions: [formula] })
    expect(yearAt(facts, 59).pays.pension.mid).toBe(0)
    // Twenty more years by 60; working on past it adds nothing to a benefit that has started.
    expect(yearAt(facts, 60).pays.pension.mid).toBe(300_000)
    expect(yearAt(facts, 65).pays.pension.mid).toBe(300_000)
    // Stopping at 50 leaves twenty years of service in all, paid from 60.
    expect(pensionStillToCome(facts, 50)).toEqual({ age: 60, monthlyCents: 200_000 })
    expect(pensionStillToCome(facts, 60)).toBeNull()
  })

  it('starts a pension with no age of its own at the planned one, or when work stops if later', () => {
    const facts = factsOf({ pensions: [pension({ statementBenefitMonthlyCents: 100_000 })] })
    expect(yearAt(facts, 64).pays.pension.mid).toBe(0)
    expect(yearAt(facts, 65).pays.pension.mid).toBe(100_000)
    expect(yearAt(facts, 70).pays.pension.mid).toBe(100_000)
  })

  it('is empty without a birth year', () => {
    expect(stopYears(factsOf({}, { birthYear: null }), NOTHING_MORE, LAST_STOP_AGE)).toEqual([])
  })
})

describe('firstStop', () => {
  it('is the first age that covers it: strong markets sooner, slow ones later', () => {
    const facts = factsOf({ usualMonthlySpendingCents: 250_000 })
    const years = stopYears(facts, NOTHING_MORE, LAST_STOP_AGE)
    const { low, mid, high } = firstStop(years)
    expect(high!).toBeLessThan(mid!)
    expect(low === null || low > mid!).toBe(true)
    const pays = (age: number) => years.find((year) => year.age === age)!.pays.savings.mid
    expect(pays(mid!)).toBeGreaterThanOrEqual(250_000)
    expect(pays(mid! - 1)).toBeLessThan(250_000)
  })

  it('is null where no age covers it', () => {
    const facts = factsOf({ usualMonthlySpendingCents: 90_000_000 })
    expect(firstStop(stopYears(facts, NOTHING_MORE, LAST_STOP_AGE))).toEqual({
      low: null,
      mid: null,
      high: null,
    })
  })
})

describe('spentDown', () => {
  it('spends the savings to nothing, sooner in slow markets', () => {
    const facts = factsOf()
    const points = spentDown(facts, yearAt(facts, 55))
    expect(points[0]).toMatchObject({ age: 55, mid: yearAt(facts, 55).mid })
    expect(points.at(-1)).toMatchObject({ age: LAST_AGE, mid: 0 })
    const gone = goneBy(points)
    expect(gone.low!).toBeLessThan(gone.mid!)
    expect(gone.mid!).toBeLessThanOrEqual(gone.high!)
  })

  it('lets a pension carry its part once it starts', () => {
    const carried = factsOf({
      pensions: [pension({ statementBenefitMonthlyCents: 500_000, benefitAge: 58 })],
    })
    const points = spentDown(carried, yearAt(carried, 55))
    // From 58 the pension covers everything, so what is left only grows.
    expect(points[4]!.mid).toBeGreaterThan(points[3]!.mid)
    expect(goneBy(points)).toEqual({ low: null, mid: null, high: null })
  })
})

describe('couldStop', () => {
  it('says the ages, what they cover and that nothing is missing', () => {
    const answer = couldStop(factsOf(), NOTHING_MORE)!
    expect(answer.needMonthlyCents).toBe(400_000)
    expect(answer.uncounted).toBeNull()
    expect(answer.ages.high).not.toBeNull()
  })

  it('names what would bring the age closer', () => {
    expect(couldStop(factsOf({ paystubKnown: false }), NOTHING_MORE)!.uncounted).toBe('payroll')
    const unknown = factsOf({ pensions: [pension()] })
    expect(couldStop(unknown, NOTHING_MORE)!.uncounted).toBe('pension_benefit')
  })

  it('is null with no birth year, or nothing known to live on', () => {
    expect(couldStop(factsOf({}, { birthYear: null }), NOTHING_MORE)).toBeNull()
    expect(couldStop(factsOf({ usualMonthlySpendingCents: null }), NOTHING_MORE)).toBeNull()
  })

  it('puts by what a usual month leaves, as what is lived on is usual spending too', () => {
    const facts = { monthlyCents: 100_000, costs: [], endings: [] }
    const plan = { doneIn: { cards: 6 } }
    const usual = { monthlyCents: 40_000, plan: { doneIn: { cards: 20 } } }
    expect(freeAsLived({ facts, plan, usual })).toEqual([{ monthlyCents: 40_000, fromMonth: 20 }])
    // A month that spends all it brings in puts nothing by, whatever the plan says.
    expect(freeAsLived({ facts, plan, usual: { monthlyCents: -5_000, plan: null } })).toEqual([])
    expect(freeAsLived({ facts, plan, usual: null })).toEqual([
      { monthlyCents: 100_000, fromMonth: 6 },
    ])
  })

  it('counts the plan’s free money only when its list is done some day', () => {
    const plan = { facts: factsOf() }
    const later = {
      monthlyCents: 100_000,
      costs: [],
      endings: [{ name: 'Car loan', monthlyCents: 5_000, inMonths: 3 }],
    }
    const doneIn = (cards: number | null, usual: BothPaces['usual'] = null) =>
      couldStopWith(plan, { facts: later, plan: { doneIn: { cards } }, usual })!
    const [done, never] = [doneIn(12), doneIn(null)]
    expect(done.ages.mid!).toBeLessThan(never.ages.mid ?? Infinity)
    expect(never).toEqual(couldStop(plan.facts, NOTHING_MORE))
    expect(freeLater(later, { doneIn: { cards: null } })).toEqual([])
    // The payment that ended while the cards still took everything joins with the rest.
    expect(freeLater(later, { doneIn: { cards: 12 } })).toEqual([
      { monthlyCents: 100_000, fromMonth: 12 },
      { monthlyCents: 5_000, fromMonth: 12 },
    ])
    expect(freeLater(later, { doneIn: { cards: 1 } })[1]).toEqual({
      monthlyCents: 5_000,
      fromMonth: 3,
    })
  })
})

describe('a loan that ends', () => {
  /** A car loan paid off in two years, held in the $4,000 lived on. */
  const car = {
    billId: 'car',
    name: 'Car loan',
    monthlyCents: 50_000,
    lastDueOn: '2028-11-14',
    inMonths: 24,
    inSpending: true,
  }
  const needs = (facts: RetirementInput) =>
    stopYears(facts, NOTHING_MORE, 43).map(({ needCents }) => needCents)

  it('is lived on until it is paid off, and not after', () => {
    expect(needs(factsOf({ endings: [car] }))).toEqual([400_000, 400_000, 350_000, 350_000])
  })

  it('changes nothing lived on when its payments are no spending, or the income was chosen', () => {
    const moved = { ...car, inSpending: false }
    expect(new Set(needs(factsOf({ endings: [moved] })))).toEqual(new Set([400_000]))
    const chosen = factsOf({ endings: [car] }, { targetMonthlyIncomeCents: 380_000 })
    expect(new Set(needs(chosen))).toEqual(new Set([380_000]))
  })

  it('makes work a choice sooner, and the savings last longer', () => {
    const without = couldStop(factsOf(), NOTHING_MORE)!
    const facts = factsOf({ endings: [car] })
    const answer = couldStop(facts, NOTHING_MORE)!
    expect(answer.needMonthlyCents).toBe(400_000)
    expect(answer.ages.high!).toBeLessThan(without.ages.high!)
    const left = (one: RetirementInput) => spentDown(one, yearAt(one, 60))[3]!.mid
    expect(left(facts)).toBeGreaterThan(left(factsOf()))
  })

  it('judges the planned age by what is lived on then', () => {
    const { projection } = retirement(
      { usualMonthlySpendingCents: 400_000, endings: [car], paystubKnown: true },
      { birthYear: 1986, retirementAge: 65 },
    )
    expect(projection!.target).toEqual({
      monthlyCents: 350_000,
      nowMonthlyCents: 400_000,
      source: 'spending',
    })
  })
})
