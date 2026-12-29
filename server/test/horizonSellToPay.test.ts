// Investments outside retirement beside the debt (horizon/sellToPay.ts),
// then read from stored data through get_invested_beside_debt. Every name and
// amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CARDS, lookAhead, lookAtUsual, type AheadFacts } from '../src/domain/horizon/ahead.js'
import type { MonthsAhead } from '../src/domain/horizon/changedMonth.js'
import { sellToPay } from '../src/domain/horizon/sellToPay.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { CARD } from './fixtures/split.js'
import { createTestContext, insertBankAccount, resetData } from './helpers.js'

/** A $2,000 card at 24.99%, with $300 a month for it on the budgets and $100 as spending usually goes. */
const monthsAhead = (toCardsCents = 0, usualCents = 10_000): MonthsAhead => {
  const facts: AheadFacts = {
    ...{ debts: [CARD], payoffOrder: 'rate', minimumsOnly: false },
    ...{ monthlyCents: 30_000, costs: [], endings: [], goals: [] },
  }
  const choice = { order: [CARDS], toCardsCents, toGoalsCents: 0 }
  return { facts, choice, usual: { monthlyCents: usualCents } }
}

describe('sellToPay', () => {
  it('saves the interest between the two ways, on the budgets and as spending usually goes', () => {
    const { facts, choice } = monthsAhead()
    const paying = { ...choice, toCardsCents: 100_000 }
    const paid = sellToPay(monthsAhead(), 100_000, 6)!
    const [asIs, sold] = [lookAhead(facts, choice), lookAhead(facts, paying)]
    expect(paid).toMatchObject({
      ...{ paidCents: 100_000, savesCents: asIs.interestCents - sold.interestCents },
      ...{ months: asIs.doneIn[CARDS], monthsPaid: sold.doneIn[CARDS] },
    })
    const [slow, slowSold] = [choice, paying].map((one) => lookAtUsual(facts, 10_000, one)!)
    expect(paid.asUsual).toMatchObject({
      ...{ savesCents: slow!.interestCents - slowSold!.interestCents },
      ...{ months: slow!.doneIn[CARDS], monthsPaid: slowSold!.doneIn[CARDS] },
    })
    // The longer the debt lasts, the more the same money saves.
    expect(paid.asUsual!.savesCents).toBeGreaterThan(paid.savesCents)
  })

  it('grows what is left invested for as long as the debt lasts', () => {
    const paid = sellToPay(monthsAhead(), 100_000, 6)!
    for (const { months, grows } of [paid, paid.asUsual!]) {
      const earned = (rate: number) => Math.round(100_000 * ((1 + rate) ** (months / 12) - 1))
      expect(grows).toEqual({ low: earned(0.04), mid: earned(0.06), high: earned(0.08) })
    }
  })

  it('pays no more than is owed, today’s payment aside', () => {
    expect(sellToPay(monthsAhead(150_000), 900_000, 6)).toMatchObject({
      ...{ paidCents: 50_000, monthsPaid: 0 },
    })
  })

  it('has nothing to compare with nothing to sell or nothing owed', () => {
    expect(sellToPay(monthsAhead(), 0, 6)).toBeNull()
    expect(sellToPay(monthsAhead(200_000), 100_000, 6)).toBeNull()
  })

  it('says only the budgets while the usual spending is not known, or never clears the debt', () => {
    const { facts, choice } = monthsAhead()
    expect(sellToPay({ facts, choice, usual: null }, 100_000, 6)!.asUsual).toBeNull()
    expect(sellToPay(monthsAhead(0, -10_000), 100_000, 6)!.asUsual).toBeNull()
  })
})

describe('get_invested_beside_debt', () => {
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
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  })

  /** An investment account holding one fund at this value, bought for $1,000. */
  async function invested(subtype: string, valueCents: number): Promise<string> {
    const { accountId } = await insertBankAccount(ctx.db, {
      ...{ name: subtype, type: 'investment', subtype, balanceCents: valueCents },
    })
    await ctx.db.query(
      `INSERT INTO account_holdings (account_id, security_id, name, quantity, value_cents, cost_basis_cents)
       VALUES ($1, 'fund', 'Acme Fund', 1, $2, 100000)`,
      [accountId, valueCents],
    )
    return accountId
  }

  it('counts what is free to sell and in sight only, with its gain', async () => {
    await invested('brokerage', 130_000)
    for (const subtype of ['ira', 'hsa', '529', 'utma']) await invested(subtype, 900_000)
    const hidden = await invested('brokerage', 50_000)
    await call('update_account', { id: hidden, hidden: true })
    expect(await call('get_invested_beside_debt')).toEqual({
      ...{ investedCents: 130_000, gainCents: 30_000, returnPercent: 6, paid: null },
      lossCountsBy: null,
    })
  })

  it('knows no gain without a cost', async () => {
    await insertBankAccount(ctx.db, {
      ...{ name: 'Shares', type: 'investment', subtype: 'brokerage', balanceCents: 40_000 },
    })
    expect(await call('get_invested_beside_debt')).toMatchObject({
      ...{ investedCents: 40_000, gainCents: null, lossCountsBy: null },
    })
  })

  it('counts a loss on the taxes of the year it is sold in', async () => {
    await invested('brokerage', 70_000)
    expect(await call('get_invested_beside_debt')).toMatchObject({
      ...{ gainCents: -30_000, lossCountsBy: '2026-12-31' },
    })
  })

  it('compares it with the very months get_horizon gives', async () => {
    const { accountId } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 300_000 },
    })
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
    const card = await insertBankAccount(ctx.db, {
      ...{ name: 'Acme Card', type: 'credit', balanceCents: 900_000 },
    })
    await call('update_account', { id: card.accountId, aprPercent: 24.99 })
    await invested('brokerage', 130_000)
    const { ahead } = await call('get_horizon')
    const { paid } = await call('get_invested_beside_debt')
    expect(paid).toEqual(sellToPay(ahead!, 130_000, 6))
    expect(paid!.paidCents).toBe(130_000)
  })
})
