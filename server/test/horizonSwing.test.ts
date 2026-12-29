// How rough the usual pace's payoff date is (horizon/swing.ts). Pure.

import { describe, expect, it } from 'vitest'
import { CARDS, lookAtUsual, type AheadFacts } from '../src/domain/horizon/ahead.js'
import { SWING_CENTS, usualSwing } from '../src/domain/horizon/swing.js'
import { CARD } from './fixtures/split.js'

/** One card owing $2,000 at 24.99%. */
const FACTS: AheadFacts = {
  debts: [CARD],
  payoffOrder: 'rate',
  minimumsOnly: false,
  monthlyCents: 50_000,
  costs: [],
  endings: [],
  goals: [],
}
const CHOICE = { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 }
const swing = (monthlyCents: number, facts = FACTS) => usualSwing(facts, monthlyCents, CHOICE)

describe('usualSwing', () => {
  it('gives the date on a little less and a little more spending when they are far apart', () => {
    const monthsAt = (cents: number) => lookAtUsual(FACTS, cents, CHOICE)!.doneIn[CARDS]
    const found = swing(20_000)!
    expect(found).toEqual({
      spendingLess: monthsAt(20_000 + SWING_CENTS),
      spendingMore: monthsAt(20_000 - SWING_CENTS),
    })
    expect(found.spendingMore! - found.spendingLess!).toBeGreaterThan(6)
  })

  it('says never when a little more spending leaves nothing', () => {
    expect(swing(9_000)!.spendingMore).toBeNull()
  })

  it('gives nothing when the date hardly moves, or there is none to move', () => {
    expect(swing(80_000)).toBeNull()
    expect(swing(-5_000)).toBeNull()
    expect(swing(20_000, { ...FACTS, debts: [] })).toBeNull()
  })
})
