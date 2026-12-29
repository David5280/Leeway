// Moving a debt to a lower rate: the comparison itself, then read from stored
// data through try_lower_rate. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CARDS, lookAhead, type AheadFacts } from '../src/domain/horizon/ahead.js'
import { moveDebt } from '../src/domain/horizon/moveDebt.js'
import { actionCaller } from './actionCaller.js'
import { CARD, STORE_CARD } from './fixtures/split.js'
import { createTestContext, resetData } from './helpers.js'

/** $2,000 at 24.99% and $500 free a month, or the changes given. */
const facts = (changes: Partial<AheadFacts> = {}): AheadFacts => ({
  ...{ debts: [CARD], payoffOrder: 'rate', minimumsOnly: false },
  ...{ monthlyCents: 50_000, costs: [], endings: [], goals: [] },
  ...changes,
})
const CHOICE = { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 }

const FREE_YEAR = { aprBps: 0, months: 12, feeBps: 300 }

describe('moveDebt', () => {
  it('costs only the fee when it is gone before the rate ends', () => {
    // 3% of $2,000 is $60, and $2,060 at $500 a month takes five.
    const { stay, ...moved } = moveDebt(facts(), CHOICE, FREE_YEAR)!
    expect(moved).toEqual({
      movedCents: 200_000,
      move: { feeCents: 6_000, months: 5, costCents: 6_000 },
      savesCents: stay.costCents - 6_000,
    })
    // Staying is the owner's own plan, as every screen gives it.
    const plan = lookAhead(facts(), CHOICE)
    expect(stay).toEqual({ months: plan.doneIn[CARDS], costCents: plan.interestCents })
  })

  it('charges the dearest rate of today once the offer ends', () => {
    const debts = [CARD, STORE_CARD]
    const short = moveDebt(facts({ debts }), CHOICE, { ...FREE_YEAR, months: 1 })!
    // $2,800 and the $84 fee, less $500, leaves $2,384 at 29.99%.
    expect(short.move.costCents).toBeGreaterThan(8_400 + 5_957)
    expect(short.move.months).toBe(7)
  })

  it('keeps a loan at its rate until it is gone', () => {
    const loan = { aprBps: 1_200, months: null, feeBps: 0 }
    const { stay, move } = moveDebt(facts(), CHOICE, loan)!
    expect(move.feeCents).toBe(0)
    expect(move.costCents).toBeGreaterThan(0)
    expect(move.costCents).toBeLessThan(stay.costCents)
  })

  it('says when moving costs more', () => {
    const dear = { aprBps: 3_500, months: null, feeBps: 500 }
    expect(moveDebt(facts(), CHOICE, dear)!.savesCents).toBeLessThan(0)
  })

  it('has no end for a payment that never beats the interest', () => {
    const slow = facts({ minimumsOnly: true, monthlyCents: 0 })
    const { move } = moveDebt(slow, CHOICE, { aprBps: 9_900, months: null, feeBps: 0 })!
    expect(move.months).toBeNull()
  })

  it('takes a plan of minimums to keep paying what they are now', () => {
    const { stay } = moveDebt(facts({ minimumsOnly: true, monthlyCents: 0 }), CHOICE, FREE_YEAR)!
    const falling = lookAhead(facts({ minimumsOnly: true, monthlyCents: 0 }), CHOICE)
    expect(stay.months).toBeLessThan(falling.doneIn[CARDS]!)
  })

  it('is nothing once today clears them', () => {
    expect(moveDebt(facts(), { ...CHOICE, toCardsCents: 200_000 }, FREE_YEAR)).toBeNull()
  })
})

describe('try_lower_rate', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
  })

  it('has nothing to compare without a plan', async () => {
    expect(await call('try_lower_rate', { aprPercent: 0, months: 15 })).toEqual({ result: null })
  })
})
