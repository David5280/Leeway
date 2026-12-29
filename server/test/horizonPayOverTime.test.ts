// A purchase on a 0% payment plan beside the money plan: the comparison
// itself, then read from stored data through try_pay_over_time. Every name
// and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CARDS, lookAhead, type AheadFacts } from '../src/domain/horizon/ahead.js'
import { payOverTime } from '../src/domain/horizon/payOverTime.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { CARD } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

/** $2,000 at 24.99% and $500 free a month, or the changes given. */
const facts = (changes: Partial<AheadFacts> = {}): AheadFacts => ({
  ...{ debts: [CARD], payoffOrder: 'rate', minimumsOnly: false },
  ...{ monthlyCents: 50_000, costs: [], endings: [], goals: [] },
  ...changes,
})
const choice = { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 }

describe('payOverTime', () => {
  it('takes its payment from what the debt gets, so the debt lasts longer and charges more', () => {
    const paid = payOverTime({ facts: facts(), choice }, 240_000, 12)
    // $2,400 over 12 months is $200 each, and $300 a month clears the debt later than $500.
    expect(paid).toMatchObject({ monthlyCents: 20_000, months: 12 })
    expect(paid.debtGoneIn).toEqual({ without: 5, with: 8 })
    expect(paid.addedInterestCents).toBeGreaterThan(5_000)
    // Without it is the owner's own plan, as every screen gives it.
    expect(lookAhead(facts(), choice).doneIn[CARDS]).toBe(paid.debtGoneIn.without)
  })

  it('frees the money again after its last payment', () => {
    const short = payOverTime({ facts: facts(), choice }, 60_000, 2)
    const long = payOverTime({ facts: facts(), choice }, 60_000, 12)
    expect(short.monthlyCents).toBe(30_000)
    expect(short.debtGoneIn.with).toBeLessThanOrEqual(6)
    // Paying it slower leaves more for the debt first, so the debt charges less.
    expect(long.addedInterestCents).toBeLessThan(short.addedInterestCents)
  })

  it('changes nothing with no debt', () => {
    expect(payOverTime({ facts: facts({ debts: [] }), choice }, 60_000, 12)).toEqual({
      ...{ monthlyCents: 5_000, months: 12, addedInterestCents: 0 },
      debtGoneIn: { without: 0, with: 0 },
    })
  })
})

describe('try_pay_over_time', () => {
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

  it('has nothing to look ahead from without a plan', async () => {
    expect(await call('try_pay_over_time', { amountCents: 60_000 })).toEqual({ result: null })
  })

  it('works from the very plan the Horizon gives, 12 months unless told', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 300_000 },
    })
    await insertPaychecks(ctx.db, checking, BIWEEKLY, 210_000)
    for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
      await insertBankTransaction(ctx.db, checking, { date, name: 'SHOP', amountCents: 150_000 })
    }
    const { accountId: card } = await insertBankAccount(ctx.db, {
      ...{ name: 'Acme Card', type: 'credit', balanceCents: 900_000 },
    })
    await call('update_account', { id: card, aprPercent: 24.99 })
    const { result } = await call('try_pay_over_time', { amountCents: 360_000 })
    const { ahead } = await call('get_horizon')
    expect(result).toEqual(payOverTime(ahead!, 360_000, 12))
    expect(result!.debtGoneIn.without).toBe(ahead!.plan.doneIn[CARDS])
  })
})
