import { describe, expect, it } from 'vitest'
import { splitPaycheck, type SplitFacts } from '../src/domain/playbook/split.js'
import { sentToday } from '../src/domain/savings/sentToday.js'
import { BASE, CARD, MET_FUND } from './fixtures/split.js'

/** $800 free beyond bills and essentials, a card at $2,000 and a cushion $500 short. */
const FACTS: SplitFacts = {
  ...BASE,
  debts: [CARD],
  emergency: { ...MET_FUND, starterShortCents: 50_000, shortCents: 50_000 },
}
const splitBy = (cardPlan: SplitFacts['cardPlan']) => splitPaycheck({ ...FACTS, cardPlan })
const SPLITS = {
  split: splitBy('split'),
  statement: splitBy('statement'),
  minimums: splitBy('minimums'),
}
const sent = (toCardsCents: number, toSavingsCents: number, cushionShortCents = 50_000) =>
  sentToday(
    { cardPlan: 'split', share: { toCardsCents, toSavingsCents } },
    SPLITS,
    cushionShortCents,
  )

describe('sentToday', () => {
  it('sends what the moves say under the owner’s plan, and as each other split would beside it', () => {
    // The minimum and half of the rest, $425 in all, with the other $375 to the cushion.
    expect(sent(42_500, 37_500)).toEqual({
      split: { toCardsCents: 42_500, toCushionCents: 37_500 },
      statement: { toCardsCents: 80_000, toCushionCents: 0 },
      minimums: { toCardsCents: 5_000, toCushionCents: 50_000 },
    })
  })

  it('never sends less than nothing once the paycheck is used up', () => {
    expect(sent(0, 0).minimums).toEqual({ toCardsCents: 0, toCushionCents: 12_500 })
    expect(sent(0, 0).statement).toEqual({ toCardsCents: 37_500, toCushionCents: 0 })
  })

  it('gives the cushion no more than it is short', () => {
    expect(sent(42_500, 90_000, 20_000).split.toCushionCents).toBe(20_000)
  })
})
