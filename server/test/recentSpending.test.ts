import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AnyAction } from '../src/actions/action.js'
import { runAction } from '../src/actions/action.js'
import { findAction } from '../src/actions/index.js'
import type { AppContext } from '../src/context.js'
import { recentSpending } from '../src/domain/budgetReport.js'
import { getSettings } from '../src/domain/settings.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

let ctx: AppContext

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(name: string, input: unknown = {}): Promise<any> {
  return runAction(ctx, findAction(name) as AnyAction, input)
}

beforeAll(async () => {
  // Today is Nov 17, 2026; periods are calendar months, so 13 days are left after today.
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})

let accountId: string
let food: { id: string }

beforeEach(async () => {
  await resetData(ctx.db)
  accountId = (await insertBankAccount(ctx.db)).accountId
  food = await call('create_category', { name: 'Food', budgetCents: 60000 })
})

/** A grocery purchase, filed under Food. */
async function spend(date: string, amountCents: number) {
  const id = await insertBankTransaction(ctx.db, accountId, { date, name: 'Grocer', amountCents })
  await call('categorize_transactions', { ids: [id], categoryId: food.id })
}

/** Where Food, all spending and the pace chart say the month lands. */
async function projections() {
  const budget = await call('get_budget')
  const pace = await call('get_spending_pace')
  const row = budget.categories.find((c: { categoryId: string }) => c.categoryId === food.id)
  return [row.projectedCents, budget.totals.projectedCents, pace.projectedCents]
}

describe('projections from recent spending', () => {
  it('run on the last 28 days, across the period boundary, and agree everywhere', async () => {
    await spend('2026-10-01', 50000) // before the 28 days (Oct 20 to Nov 16): left out
    await spend('2026-10-25', 14000)
    await spend('2026-11-02', 14000)
    const recent = await recentSpending(ctx.db, await getSettings(ctx.db), '2026-11-17')
    expect(recent).toEqual({
      days: 28,
      totals: [{ categoryId: food.id, amountCents: 28000, count: 2 }],
      today: [],
      scheduled: [],
    })
    // $140 spent this month plus $10 a day (28 days, $280) for today and the 13 days after it.
    expect(await projections()).toEqual([28000, 28000, 28000])
  })

  it('keep a monthly charge on its schedule instead of spreading it over the days', async () => {
    const car = await call('create_category', { name: 'Car', budgetCents: 50000 })
    // Paid on the 20th: Oct 20 is the first of the 28 days, and the next falls on Nov 20, this month.
    for (const date of ['2026-08-20', '2026-09-20', '2026-10-20']) {
      const id = await insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'Hyundai Motor Finance',
        amountCents: 41035,
      })
      await call('categorize_transactions', { ids: [id], categoryId: car.id })
    }
    await spend('2026-11-02', 14000)
    const budget = await call('get_budget')
    const row = budget.categories.find((c: { categoryId: string }) => c.categoryId === car.id)
    // Nothing paid yet this month, one payment to come; no daily rate from the October one.
    expect(row.projectedCents).toBe(41035)
    // Food runs at $5 a day (its $140 over 28 days) for today and the 13 days after it.
    expect(budget.totals.projectedCents).toBe(14000 + 7000 + 41035)
    // The pace chart follows both budgeted categories the same way.
    expect((await call('get_spending_pace')).projectedCents).toBe(14000 + 7000 + 41035)
  })

  it('expect no more of a charge the owner cancelled, nor a daily rate from it', async () => {
    for (const date of ['2026-08-20', '2026-09-20', '2026-10-20']) {
      const id = await insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'Hulu',
        amountCents: 2000,
      })
      await call('categorize_transactions', { ids: [id], categoryId: food.id })
    }
    expect(await projections()).toEqual([2000, 2000, 2000])
    const [{ key }] = await call('find_recurring')
    await call('dismiss_recurring', { key, cancelled: true })
    expect(await projections()).toEqual([0, 0, 0])
  })

  describe('with a tracked bill filed under Food', () => {
    const mealKit = () =>
      call('create_bill', {
        ...{ name: 'Meal kit', amountCents: 5600, cadence: 'month', categoryId: food.id },
        ...{ anchorDate: '2026-10-25', matchPattern: 'meal kit' },
      })
    const paid = async (date: string, amountCents: number) => {
      const id = await insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'Meal kit',
        amountCents,
      })
      await call('categorize_transactions', { ids: [id], categoryId: food.id })
    }

    it('count it on its due date, never a share of its last payment each day', async () => {
      await spend('2026-10-01', 100) // before the 28 days, so all of them count
      await spend('2026-11-02', 14000)
      await paid('2026-10-25', 4200)
      // Due Nov 25, at what the next one is likely to be, over Food's $5 a day for 14 days.
      await mealKit()
      expect(await projections()).toEqual([26600, 26600, 26600])
    })

    it('count it once when its charges already read as repeating', async () => {
      for (const date of ['2026-08-25', '2026-09-25', '2026-10-25']) await paid(date, 5600)
      expect(await projections()).toEqual([5600, 5600, 5600])
      await mealKit()
      expect(await projections()).toEqual([5600, 5600, 5600])
    })
  })

  it('use the days there are when the history is shorter', async () => {
    await spend('2026-11-10', 7000)
    // Seven whole days of history (Nov 10 to 16) at $10 a day.
    expect(await projections()).toEqual([21000, 21000, 21000])
    // What is spent today is part of its usual day, so the month still lands there.
    await spend('2026-11-17', 800)
    expect(await projections()).toEqual([21000, 21000, 21000])
  })

  it('have nothing to go on before the first transaction', async () => {
    expect(await recentSpending(ctx.db, await getSettings(ctx.db), '2026-11-17')).toBeNull()
    expect(await projections()).toEqual([0, 0, 0])
  })
})
