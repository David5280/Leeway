import { describe, expect, it } from 'vitest'
import { addedLater, laterFacts, listDoneIn, type LaterFacts } from '../src/domain/horizon/later.js'
import { retirementSchema } from '../src/domain/retirement/assumptions.js'
import { growthBand, savedBand } from '../src/domain/retirement/projection.js'

const RATES = { returnPercent: 6, inflationPercent: 2.5 }
const FACTS: LaterFacts = {
  monthlyCents: 50_000,
  age: 40,
  atAge: 65,
  monthsToGo: 300,
  ...RATES,
  alreadyBand: { low: 1, mid: 2, high: 3 },
}

describe('savedBand', () => {
  it('matches the retirement projection for the same money over whole years', () => {
    const input = { balanceCents: 0, monthlyContributionCents: 50_000, years: 25, ...RATES }
    const { low, mid, high } = growthBand(input, 40).at(-1)!
    expect(savedBand(50_000, 300, RATES)).toEqual({ low, mid, high })
  })

  it('is nothing with no months to go', () => {
    expect(savedBand(50_000, -3, RATES)).toEqual({ low: 0, mid: 0, high: 0 })
  })
})

describe('addedLater', () => {
  it('starts once the last thing on the list is done', () => {
    expect(addedLater(FACTS, { doneIn: { cards: 10, trip: 14 } })).toEqual(
      savedBand(50_000, 286, RATES),
    )
  })

  it('starts now with nothing on the list', () => {
    expect(listDoneIn({ doneIn: {} })).toBe(0)
    expect(addedLater(FACTS, { doneIn: { cards: 0 } })).toEqual(savedBand(50_000, 300, RATES))
  })

  it('adds nothing when the list is never done, or done after retirement', () => {
    const nothing = { low: 0, mid: 0, high: 0 }
    expect(addedLater(FACTS, { doneIn: { cards: null, trip: 4 } })).toEqual(nothing)
    expect(addedLater(FACTS, { doneIn: { cards: 400 } })).toEqual(nothing)
  })
})

describe('laterFacts', () => {
  it('waits for a birth year', () => {
    const assumptions = retirementSchema.parse({})
    expect(laterFacts({ projection: null, assumptions }, 50_000)).toBeNull()
  })
})
