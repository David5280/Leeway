// A tracked bill with no budget of its own stays out of the budgets' room,
// read from stored bills. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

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

it('reads a bill category as bills, and a subscription category as no budget', async () => {
  const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
  const car = await call('create_category', { name: 'Car payment', kind: 'expense' })
  const apps = await call('create_category', { name: 'Apps', kind: 'expense' })
  const food = await call('create_category', { name: 'Food', kind: 'expense', budgetCents: 50_000 })
  const bill = { cadence: 'month', anchorDate: '2026-11-10' } as const
  await call('create_bill', {
    ...bill,
    name: 'Acme Auto Loan',
    amountCents: 40_000,
    categoryId: car.id,
  })
  await call('create_bill', {
    ...bill,
    name: 'Acme Music',
    kind: 'subscription',
    amountCents: 1_000,
    categoryId: apps.id,
  })
  for (const [name, cents, categoryId] of [
    ['ACME AUTO LOAN', 40_000, car.id],
    ['ACME MUSIC', 1_000, apps.id],
    ['CORNER MARKET', 10_000, food.id],
  ] as const) {
    await insertBankTransaction(ctx.db, accountId, { date: '2026-11-10', name, amountCents: cents })
    await ctx.db.query('UPDATE transactions SET category_id = $1 WHERE name = $2', [
      categoryId,
      name,
    ])
  }
  const { totals, categories } = await call('get_budget', {})
  const status = (id: string) => categories.find((row) => row.categoryId === id)?.status
  expect([status(car.id), status(apps.id)]).toEqual(['bills', 'no_budget'])
  expect(totals).toMatchObject({ billsSpentCents: 40_000, unbudgetedSpentCents: 1_000 })
  expect(totals.leftCents).toBe(50_000 - 10_000 - 1_000)
})
