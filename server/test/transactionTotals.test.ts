// What a search comes to (get_transaction_totals): in the days asked about, in
// each of the last twelve months, and in an average one.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { averageOf, type MatchMonth } from '../src/domain/transactionTotals.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

let ctx: AppContext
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

/** Two coffees in September, one in October, one this month (November 2026), and a grocery run. */
async function aFewMonths() {
  const { accountId } = await insertBankAccount(ctx.db)
  const add = (date: string, name: string, amountCents: number) =>
    insertBankTransaction(ctx.db, accountId, { date, name, amountCents })
  await add('2026-08-20', 'CORNER GROCERY', 5_000)
  await add('2026-09-04', 'BEAN HOUSE COFFEE', 600)
  await add('2026-09-20', 'BEAN HOUSE COFFEE', 1_000)
  await add('2026-10-08', 'BEAN HOUSE COFFEE', 800)
  const latest = await add('2026-11-05', 'BEAN HOUSE COFFEE', 700)
  return { accountId, add, latest }
}

const spentByMonth = (months: MatchMonth[]) =>
  Object.fromEntries(
    months.filter((month) => month.count > 0).map((month) => [month.start, month.spentCents]),
  )

describe('get_transaction_totals', () => {
  it('adds up a search over all of it, by month, and in an average one', async () => {
    const { latest } = await aFewMonths()
    const { total, biggest, months, averageMonth } = await call('get_transaction_totals', {
      search: 'coffee',
    })
    expect(total).toEqual({ spentCents: 3_100, incomeCents: 0, count: 4 })
    expect(biggest).toMatchObject({ date: '2026-09-20', amountCents: 1_000 })
    expect(biggest!.id).not.toBe(latest)
    expect(months).toHaveLength(12)
    expect(months.at(-1)).toMatchObject({ start: '2026-11-01', current: true })
    expect(spentByMonth(months)).toEqual({
      '2026-09-01': 1_600,
      '2026-10-01': 800,
      '2026-11-01': 700,
    })
    // September and October: the history starts partway through August, and November is running.
    expect(averageMonth).toEqual({ spentCents: 1_200, incomeCents: 0 })
  })

  it('narrows the total to the dates asked about, and never the months', async () => {
    await aFewMonths()
    const asked = { search: 'coffee', start: '2026-10-01', end: '2026-10-31' }
    const { total, biggest, months } = await call('get_transaction_totals', asked)
    expect(total).toMatchObject({ spentCents: 800, count: 1 })
    expect(biggest).toMatchObject({ date: '2026-10-08' })
    expect(Object.keys(spentByMonth(months))).toHaveLength(3)
  })

  it('counts everything as the budget does with nothing asked for', async () => {
    const { accountId, add } = await aFewMonths()
    const left = await add('2026-11-06', 'WORK LUNCH', 4_000)
    await call('update_transaction', { id: left, excluded: true })
    const hidden = await insertBankAccount(ctx.db, { name: 'Old card' })
    await insertBankTransaction(ctx.db, hidden.accountId, {
      date: '2026-11-06',
      name: 'SOMETHING ELSE',
      amountCents: 9_000,
    })
    await call('update_account', { id: hidden.accountId, hidden: true })
    const { totals, period } = await call('get_budget', { offset: 0 })
    const { total } = await call('get_transaction_totals', { start: period.start })
    expect(total.spentCents).toBe(totals.spentCents)
    expect(total).toMatchObject({ spentCents: 700, count: 1 })
    // An account asked for by name is wanted even so.
    expect(
      (await call('get_transaction_totals', { accountId: hidden.accountId })).total.spentCents,
    ).toBe(9_000)
    expect((await call('get_transaction_totals', { accountId })).total.count).toBe(5)
  })

  it('counts only the part of a split in the category asked about', async () => {
    const { add } = await aFewMonths()
    const food = await call('create_category', { name: 'Food' })
    const home = await call('create_category', { name: 'Household' })
    const run = await add('2026-11-07', 'CORNER GROCERY', 10_000)
    await call('update_transaction', { id: run, categoryId: food.id })
    await call('split_transaction', {
      id: run,
      parts: [{ categoryId: home.id, amountCents: 3_000 }],
    })
    const spentIn = async (categoryId: string) =>
      (await call('get_transaction_totals', { categoryId, start: '2026-11-07' })).total.spentCents
    expect(await spentIn(food.id)).toBe(7_000)
    expect(await spentIn(home.id)).toBe(3_000)
  })

  it('finds what still needs a category, and nothing at all', async () => {
    await aFewMonths()
    const unfiled = await call('list_transactions', { categoryId: 'uncategorized' })
    const { total } = await call('get_transaction_totals', { categoryId: 'uncategorized' })
    expect(total.count).toBe(unfiled.total)
    const none = await call('get_transaction_totals', { search: 'yacht' })
    expect(none).toMatchObject({
      total: { spentCents: 0, incomeCents: 0, count: 0 },
      biggest: null,
      averageMonth: { spentCents: 0, incomeCents: 0 },
    })
  })
})

describe('averageOf', () => {
  const month = (start: string, spentCents: number, current = false): MatchMonth => ({
    start,
    current,
    spentCents,
    incomeCents: 0,
    count: 1,
  })

  it('has nothing to say before a whole month is held', () => {
    expect(averageOf([month('2026-11-01', 900, true)], '2026-11-03')).toBeNull()
    expect(averageOf([month('2026-10-01', 900)], '2026-10-09')).toBeNull()
    expect(averageOf([month('2026-10-01', 900)], null)).toBeNull()
  })
})
