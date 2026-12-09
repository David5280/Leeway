// A paycheck budget period's pay counts from the day the paycheck landed, so
// one paid a day early counts in the period it pays for. Every name and
// amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { withMoneyIn } from '../src/domain/budgetReport.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

describe('withMoneyIn', () => {
  it('takes income categories from money in and every other one from the period', () => {
    const categories = [
      { id: 'pay', kind: 'income' as const },
      { id: 'food', kind: 'expense' as const },
    ]
    const totals = [
      { categoryId: 'pay', amountCents: -420_000, count: 2 },
      { categoryId: 'food', amountCents: 9_000, count: 3 },
      { categoryId: null, amountCents: 500, count: 1 },
    ]
    const moneyIn = [
      { categoryId: 'pay', amountCents: -210_000, count: 1 },
      { categoryId: 'food', amountCents: 1_000, count: 1 },
    ]
    expect(withMoneyIn(totals, moneyIn, categories)).toEqual([
      { categoryId: 'food', amountCents: 9_000, count: 3 },
      { categoryId: null, amountCents: 500, count: 1 },
      { categoryId: 'pay', amountCents: -210_000, count: 1 },
    ])
  })
})

// The test clock reads Tue, Nov 17, 2026. Pay comes every other Friday, the
// newest on Nov 13, so the budget period running is Nov 13 to Nov 26.
describe('a paycheck budget period', () => {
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
    await call('update_settings', {
      period: { kind: 'paycheck', frequency: 'biweekly', anchorDate: '2026-11-13' },
    })
  })

  /** Paychecks on `days`, filed under a Paycheck income category; the checking account's id. */
  async function paid(days: string[]): Promise<string> {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertPaychecks(ctx.db, accountId, days, 210_000)
    const pay = await call('create_category', { name: 'Paycheck', kind: 'income' })
    await ctx.db.query('UPDATE transactions SET category_id = $1', [pay.id])
    return accountId
  }

  const incomeOf = async (offset: number) =>
    (await call('get_budget', { offset })).totals.incomeCents

  it('counts a paycheck paid a day early in the period it pays for', async () => {
    // The Nov 13 paycheck landed on Thursday, Nov 12.
    const accountId = await paid(BIWEEKLY.map((day) => (day === '2026-11-13' ? '2026-11-12' : day)))
    // Spending keeps the period's own days: Nov 12 is the period before.
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-12',
      name: 'CORNER CAFE',
      amountCents: 1_500,
      primary: 'FOOD_AND_DRINK',
    })
    expect(await incomeOf(0)).toBe(210_000)
    expect(await incomeOf(-1)).toBe(210_000)
    expect((await call('get_budget', { offset: -1 })).totals.spentCents).toBe(1_500)
  })

  it('counts paychecks on their paydays as the period does', async () => {
    await paid(BIWEEKLY)
    expect(await incomeOf(0)).toBe(210_000)
    expect(await incomeOf(-1)).toBe(210_000)
  })

  it('reads a period with no pay found yet', async () => {
    expect(await incomeOf(0)).toBe(0)
  })
})
