// Payday history: the pay periods so far, newest first, and one opened to
// show where its money went. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Category } from '../src/domain/categories.js'
import { categoriesOf, HISTORY_PERIODS, periodsOf } from '../src/domain/playbook/history.js'
import { keepSplit } from '../src/domain/playbook/keptPlans.js'
import { SPLIT_VERSION, type PaycheckSplit } from '../src/domain/playbook/split.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, everyDays, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'
import { CHOICE } from './fixtures/split.js'

// The test clock reads Tue, Nov 17, 2026. Pay comes every other Friday, the
// newest on Nov 13, so the pay period still running is Nov 13 to Nov 27.
const TODAY = '2026-11-17'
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

describe('periodsOf', () => {
  it('pairs paydays into periods, newest first, from the one still running', () => {
    const paydays = ['2026-10-30', '2026-11-13', '2026-11-27', '2026-12-11']
    expect(periodsOf(paydays, TODAY)).toEqual([
      { start: '2026-11-13', end: '2026-11-27' },
      { start: '2026-10-30', end: '2026-11-13' },
    ])
  })

  it('keeps only the newest periods', () => {
    const paydays = everyDays('2025-01-10', 14, 50)
    const periods = periodsOf(paydays, TODAY)
    expect(periods).toHaveLength(HISTORY_PERIODS)
    expect(periods[0]).toEqual({ start: '2026-11-13', end: '2026-11-27' })
  })
})

/** A category with only what categoriesOf reads set. */
const category = (id: string, kind: Category['kind']) =>
  ({ id, name: `Name ${id}`, color: `#${id}`, kind }) as Category

describe('categoriesOf', () => {
  const CATEGORIES = [
    category('a', 'expense'),
    category('a2', 'expense'),
    category('b', 'expense'),
    category('c', 'income'),
  ]

  it('lists spending by category, the most first, leaving out income, refunds and transfers', () => {
    const totals = [
      { categoryId: 'a', amountCents: 2_000, count: 1 },
      { categoryId: 'b', amountCents: 5_000, count: 2 },
      { categoryId: 'c', amountCents: -90_000, count: 1 },
      { categoryId: 'a2', amountCents: -300, count: 1 }, // refunds outran spending
      { categoryId: null, amountCents: 800, count: 1 }, // unfiled nets in and out, read apart
    ]
    expect(categoriesOf(CATEGORIES, totals, 6_700)).toEqual([
      { categoryId: 'b', name: 'Name b', color: '#b', cents: 5_000 },
      { categoryId: 'a', name: 'Name a', color: '#a', cents: 2_000 },
    ])
  })

  it('adds spending that no category holds as money out not yet filed', () => {
    const totals = [{ categoryId: 'a', amountCents: 2_000, count: 1 }]
    expect(categoriesOf(CATEGORIES, totals, 4_500)).toEqual([
      { categoryId: 'a', name: 'Name a', color: '#a', cents: 2_000 },
      { categoryId: null, name: 'Not sorted yet', color: null, cents: 2_500 },
    ])
  })

  it('keeps money out not yet filed when a refund outran a category', () => {
    // $20 spent, a $50 refund and $40 unfiled: spending nets to $10.
    const totals = [
      { categoryId: 'a', amountCents: 2_000, count: 1 },
      { categoryId: 'b', amountCents: -5_000, count: 1 },
    ]
    expect(categoriesOf(CATEGORIES, totals, 1_000)).toEqual([
      { categoryId: 'a', name: 'Name a', color: '#a', cents: 2_000 },
      { categoryId: null, name: 'Not sorted yet', color: null, cents: 4_000 },
    ])
  })
})

/** Files a transaction into a category. */
const file = (id: string, categoryId: string) =>
  ctx.db.query('UPDATE transactions SET category_id = $2 WHERE id = $1', [id, categoryId])

/** Checking paid $2,100 every two weeks, filed as income, with groceries in two periods. */
async function paidChecking(): Promise<string> {
  const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
  await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
  const pay = await call('create_category', { name: 'Paycheck', kind: 'income' })
  await ctx.db.query('UPDATE transactions SET category_id = $1 WHERE amount_cents < 0', [pay.id])
  const groceries = await call('create_category', { name: 'Groceries' })
  for (const [date, cents] of [
    ['2026-11-02', 9_000],
    ['2026-11-14', 12_000],
    ['2026-11-16', 3_000],
  ] as const) {
    const id = await insertBankTransaction(ctx.db, accountId, {
      date,
      name: 'ACME MARKET',
      amountCents: cents,
    })
    await file(id, groceries.id)
  }
  return accountId
}

describe('get_paycheck_history', () => {
  it('has no periods while no pay is known', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking' })
    expect(await call('get_paycheck_history', {})).toEqual({ periods: [], period: null })
  })

  it('lists the pay periods, newest first, with money in and spending in each', async () => {
    await paidChecking()
    const { periods } = await call('get_paycheck_history', {})
    expect(periods.slice(0, 2)).toEqual([
      {
        start: '2026-11-13',
        end: '2026-11-27',
        current: true,
        incomeCents: 210_000,
        spentCents: 15_000,
      },
      {
        start: '2026-10-30',
        end: '2026-11-13',
        current: false,
        incomeCents: 210_000,
        spentCents: 9_000,
      },
    ])
  })

  it('counts what is still pending, unless the owner leaves it out', async () => {
    const checking = await paidChecking()
    await insertBankTransaction(ctx.db, checking, {
      ...{ date: '2026-11-16', name: 'CORNER CAFE', amountCents: 1_500, pending: true },
    })
    const spent = async () => (await call('get_paycheck_history', {})).periods[0]!.spentCents
    expect(await spent()).toBe(16_500)
    await call('update_settings', { includePending: false })
    expect(await spent()).toBe(15_000)
  })

  it('counts a paycheck paid a day early in its own period, not the one before', async () => {
    // The Oct 30 paycheck landed on Thursday, Oct 29.
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const early = BIWEEKLY.map((day) => (day === '2026-10-30' ? '2026-10-29' : day))
    await insertPaychecks(ctx.db, accountId, early, 210_000)
    const pay = await call('create_category', { name: 'Paycheck', kind: 'income' })
    await ctx.db.query('UPDATE transactions SET category_id = $1', [pay.id])
    const { periods } = await call('get_paycheck_history', {})
    expect(periods.slice(0, 3).map((period) => [period.start, period.incomeCents])).toEqual([
      ['2026-11-13', 210_000],
      ['2026-10-30', 210_000],
      ['2026-10-16', 210_000],
    ])
  })

  it('opens the newest period: spending by category, savings and paydown', async () => {
    const checking = await paidChecking()
    const { accountId: savings } = await insertBankAccount(ctx.db, { subtype: 'savings' })
    const { accountId: card } = await insertBankAccount(ctx.db, { type: 'credit' })
    await insertBankTransaction(ctx.db, savings, {
      date: '2026-11-14',
      name: 'MOVED IN',
      amountCents: -20_000,
      primary: 'TRANSFER_IN',
    })
    await insertBankTransaction(ctx.db, card, {
      date: '2026-11-15',
      name: 'PAYMENT',
      amountCents: -30_000,
      primary: 'LOAN_PAYMENTS',
    })
    await insertBankTransaction(ctx.db, checking, {
      date: '2026-11-16',
      name: 'CORNER CAFE',
      amountCents: 1_500,
    })
    const { period } = await call('get_paycheck_history', {})
    expect(period).toMatchObject({
      start: '2026-11-13',
      current: true,
      savedCents: 20_000,
      paidDownCents: 30_000,
      split: null,
    })
    expect(period!.categories.map((row) => [row.name, row.cents])).toEqual([
      ['Groceries', 15_000],
      ['Not sorted yet', 1_500],
    ])
  })

  it('opens an older period by its payday, and none for a day that starts no period', async () => {
    await paidChecking()
    const older = await call('get_paycheck_history', { periodStart: '2026-10-30' })
    expect(older.period).toMatchObject({ start: '2026-10-30', end: '2026-11-13', current: false })
    expect(older.period!.categories.map((row) => row.cents)).toEqual([9_000])
    const none = await call('get_paycheck_history', { periodStart: '2026-11-01' })
    expect(none.period).toBeNull()
    expect(none.periods.length).toBeGreaterThan(0)
  })

  it('shows the split kept for a period with how far each step got', async () => {
    await paidChecking()
    const split: PaycheckSplit = {
      version: SPLIT_VERSION,
      ...CHOICE,
      paycheckCents: 210_000,
      carriedCents: 0,
      shortCents: 0,
      funCategoryIds: [],
      lines: [
        {
          kind: 'essentials',
          label: 'Essentials',
          amountCents: 210_000,
          reason: 'Usual spending.',
          accountId: null,
          goalId: null,
          dueDate: null,
          minimumCents: 0,
          interestSavedCents: 0,
          interestCents: 0,
        },
      ],
    }
    await keepSplit(ctx.db, { periodStart: '2026-10-30', nextPayday: '2026-11-13' }, split)
    const { period } = await call('get_paycheck_history', { periodStart: '2026-10-30' })
    expect(period!.split).toMatchObject({
      periodStart: '2026-10-30',
      nextPayday: '2026-11-13',
      lines: [{ kind: 'essentials', doneCents: 9_000, done: false }],
    })
  })
})
