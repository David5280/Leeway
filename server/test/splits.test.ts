import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { categoryTotals } from '../src/domain/categoryTotals.js'
import { spendingByRange } from '../src/domain/monthlyTotals.js'
import { splitProblem } from '../src/domain/splits.js'
import { changeLines } from '../src/chat/changeLines.js'
import { formatCents } from '../src/lib/money.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

let ctx: AppContext
const { call, callError } = actionCaller(() => ctx)

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
})

const DAY = '2026-11-10'

/** A $60.00 grocery run filed under Groceries, and a Household category to split into. */
async function groceryRun(amountCents = 6000) {
  const groceries = await call('create_category', { name: 'Groceries' })
  const household = await call('create_category', { name: 'Household' })
  const { accountId } = await insertBankAccount(ctx.db)
  const id = await insertBankTransaction(ctx.db, accountId, {
    date: DAY,
    name: 'Market',
    amountCents,
  })
  await call('update_transaction', { id, categoryId: groceries.id })
  return { id, groceries: groceries.id as string, household: household.id as string }
}

/** Each category's total for the day, by id, as every budget and report reads them. */
async function totalsByCategory(): Promise<Record<string, number>> {
  const totals = await categoryTotals(ctx.db, DAY, '2026-11-11', false)
  return Object.fromEntries(totals.map((t) => [t.categoryId ?? 'none', t.amountCents]))
}

describe('what a split may be', () => {
  it('needs the parts to leave something for the rest', () => {
    expect(splitProblem(6000, [{ categoryId: null, amountCents: 5999 }])).toBeNull()
    expect(splitProblem(6000, [{ categoryId: null, amountCents: 6000 }])).toMatch(/less than/)
    expect(splitProblem(-6000, [{ categoryId: null, amountCents: 7000 }])).toMatch(/less than/)
  })

  it('cannot split a transaction of nothing', () => {
    expect(splitProblem(0, [{ categoryId: null, amountCents: 1 }])).toMatch(/nothing/)
  })
})

describe('splitting a transaction', () => {
  it('counts each part under its category and the rest under its own', async () => {
    const run = await groceryRun()
    const split = await call('split_transaction', {
      id: run.id,
      parts: [{ categoryId: run.household, amountCents: 1500 }],
    })
    expect(split.splits).toEqual([{ categoryId: run.household, amountCents: 1500 }])
    expect(await totalsByCategory()).toEqual({ [run.groceries]: 4500, [run.household]: 1500 })
  })

  it('splits a refund into refunds', async () => {
    const run = await groceryRun(-6000)
    await call('split_transaction', {
      id: run.id,
      parts: [{ categoryId: run.household, amountCents: 1000 }],
    })
    expect(await totalsByCategory()).toEqual({ [run.groceries]: -5000, [run.household]: -1000 })
  })

  it('moves only the rest when the bank changes the amount', async () => {
    const run = await groceryRun()
    await call('split_transaction', {
      id: run.id,
      parts: [{ categoryId: run.household, amountCents: 1500 }],
    })
    await ctx.db.query('UPDATE transactions SET amount_cents = 7000 WHERE id = $1', [run.id])
    expect(await totalsByCategory()).toEqual({ [run.groceries]: 5500, [run.household]: 1500 })
  })

  it('counts a split that no longer fits the amount as none, and keeps it in case it comes back', async () => {
    const run = await groceryRun()
    const tx = await call('split_transaction', {
      id: run.id,
      parts: [{ categoryId: run.household, amountCents: 1500 }],
    })
    const setAmount = (cents: number) =>
      ctx.db.query('UPDATE transactions SET amount_cents = $2 WHERE id = $1', [tx.id, cents])
    const shown = async () => (await call('list_transactions', {})).transactions[0]?.splits

    // A hold that posts for less than the parts, then one that turns into a refund.
    for (const cents of [1500, 1000, -6000]) {
      await setAmount(cents)
      expect(await totalsByCategory()).toEqual({ [run.groceries]: cents })
      expect(await shown()).toEqual([])
    }
    await setAmount(6000)
    expect(await shown()).toEqual([{ categoryId: run.household, amountCents: 1500 }])
  })

  it('counts a transaction once under a category that holds both a part and the rest', async () => {
    const run = await groceryRun()
    await call('split_transaction', {
      id: run.id,
      parts: [{ categoryId: run.groceries, amountCents: 1000 }],
    })
    const totals = await categoryTotals(ctx.db, DAY, '2026-11-11', false)
    expect(totals).toEqual([{ categoryId: run.groceries, amountCents: 6000, count: 1 }])
  })

  it('never pairs a share of a split as one side of a move between own accounts', async () => {
    const checking = await insertBankAccount(ctx.db, { name: 'Checking' })
    const savings = await insertBankAccount(ctx.db, { name: 'Savings' })
    const out = await insertBankTransaction(ctx.db, checking.accountId, {
      date: DAY,
      name: 'Online transfer',
      amountCents: 10000,
    })
    await insertBankTransaction(ctx.db, savings.accountId, {
      date: DAY,
      name: 'Online transfer',
      amountCents: -6000,
    })
    const month = [{ start: '2026-11-01', end: '2026-12-01' }]
    const spent = async () => (await spendingByRange(ctx.db, month, false))[0]?.spentCents
    expect(await spent()).toBe(10000)
    // The rest, $60, now matches the deposit, but a share is not a charge of its own.
    await call('split_transaction', { id: out, parts: [{ categoryId: null, amountCents: 4000 }] })
    expect(await spent()).toBe(10000)
  })

  it('replaces an earlier split, and no parts puts it back whole', async () => {
    const run = await groceryRun()
    const parts = [
      { categoryId: run.household, amountCents: 1000 },
      { categoryId: null, amountCents: 500 },
    ]
    await call('split_transaction', { id: run.id, parts: [parts[0]] })
    const again = await call('split_transaction', { id: run.id, parts })
    expect(again.splits).toEqual(parts)
    expect(await totalsByCategory()).toEqual({
      [run.groceries]: 4500,
      [run.household]: 1000,
      none: 500,
    })

    const whole = await call('split_transaction', { id: run.id, parts: [] })
    expect(whole.splits).toEqual([])
    expect(await totalsByCategory()).toEqual({ [run.groceries]: 6000 })
  })

  it('finds a split transaction under the category of any of its parts', async () => {
    const run = await groceryRun()
    await call('split_transaction', {
      id: run.id,
      parts: [{ categoryId: null, amountCents: 500 }],
    })
    expect((await call('list_transactions', { categoryId: run.household })).total).toBe(0)
    expect((await call('list_transactions', { categoryId: 'uncategorized' })).total).toBe(1)
    await call('split_transaction', {
      id: run.id,
      parts: [{ categoryId: run.household, amountCents: 500 }],
    })
    expect((await call('list_transactions', { categoryId: run.household })).total).toBe(1)
    expect((await call('list_transactions', { categoryId: run.groceries })).total).toBe(1)
    expect((await call('list_transactions', { categoryId: 'uncategorized' })).total).toBe(0)
  })

  it('refuses parts that claim the whole, an unknown category and too many parts', async () => {
    const run = await groceryRun()
    const unknown = '00000000-0000-4000-8000-000000000000'
    expect(
      await callError('split_transaction', {
        id: run.id,
        parts: [{ categoryId: run.household, amountCents: 6000 }],
      }),
    ).toMatchObject({ status: 400 })
    expect(
      await callError('split_transaction', {
        id: run.id,
        parts: [{ categoryId: unknown, amountCents: 100 }],
      }),
    ).toMatchObject({ status: 400, message: 'That category does not exist' })
    const many = Array.from({ length: 10 }, () => ({ categoryId: null, amountCents: 1 }))
    expect(await callError('split_transaction', { id: run.id, parts: many })).toMatchObject({
      status: 400,
    })
    expect((await call('list_transactions', {})).transactions[0]?.splits).toEqual([])
  })
})

describe('offering a split in Chat', () => {
  it('names the transaction and each part with its category', async () => {
    const run = await groceryRun()
    const lines = await changeLines(
      ctx.db,
      'split_transaction',
      {
        id: run.id,
        parts: [
          { categoryId: run.household, amountCents: 1500 },
          { categoryId: null, amountCents: 250 },
        ],
      },
      formatCents,
    )
    expect(lines).toEqual([
      { label: 'Transaction', value: 'Market, Nov 10' },
      { label: 'Parts', value: 'Household $15; Uncategorized $2.50' },
    ])
    const whole = await changeLines(
      ctx.db,
      'split_transaction',
      { id: run.id, parts: [] },
      formatCents,
    )
    expect(whole[1]).toEqual({ label: 'Parts', value: 'None' })
  })
})
