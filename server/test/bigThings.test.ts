// The big things a year paid for, read from stored data through
// get_big_things. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

describe('get_big_things', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  let accountId: string
  const { call, callError } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
    accountId = (await insertBankAccount(ctx.db, { name: 'Card', type: 'credit' })).accountId
  })

  const bought = (date: string, name: string, amountCents: number, primary: string | null = null) =>
    insertBankTransaction(ctx.db, accountId, { date, name, amountCents, primary })

  const names = async (year = 2026) =>
    (await call('get_big_things', { year })).things.map((one) => one.name)

  it('takes each purchase of $200 or more in the year, in the order they came', async () => {
    await bought('2025-12-31', 'ACME AIR', 50_000)
    const sofa = await bought('2026-01-01', 'BIG SOFA STORE', 90_000)
    await bought('2026-05-02', 'CORNER STORE', 19_999)
    const tv = await bought('2026-05-01', 'BIG SCREEN STORE', 20_000)
    const found = await call('get_big_things', { year: 2026 })
    expect(found).toMatchObject({
      leastCents: 20_000,
      totalCents: 110_000,
      things: [
        { id: sofa, accountId, name: 'Big Sofa Store', date: '2026-01-01', amountCents: 90_000 },
        { id: tv, accountId, name: 'Big Screen Store', date: '2026-05-01', amountCents: 20_000 },
      ],
    })
    // $1,100 over the 321 days to Nov 17.
    expect(found.aMonthCents).toBe(Math.round((110_000 * (365.25 / 12)) / 321))
    expect(await names(2025)).toEqual(['Acme Air'])
  })

  it('says no monthly figure from under two months of history', async () => {
    await bought('2026-10-01', 'BIG SCREEN STORE', 20_000)
    expect((await call('get_big_things', { year: 2026 })).aMonthCents).toBeNull()
  })

  it('has nothing for a year before the history', async () => {
    expect(await call('get_big_things', { year: 2024 })).toMatchObject({
      things: [],
      totalCents: 0,
    })
    expect(await callError('get_big_things', { year: 1 })).toBeDefined()
  })

  it('leaves out fees, loan payments and what was given back whole', async () => {
    await bought('2026-03-01', 'INTEREST CHARGE', 25_000, 'BANK_FEES')
    await bought('2026-03-02', 'CAR LOAN', 40_000, 'LOAN_PAYMENTS')
    await bought('2026-03-03', 'BIG SCREEN STORE', 60_000)
    await bought('2026-04-03', 'BIG SCREEN STORE', 60_000)
    await bought('2026-04-10', 'BIG SCREEN STORE', -60_000)
    // Only part of it, and one back too late to be the same purchase.
    await bought('2026-05-01', 'BIG SOFA STORE', 90_000)
    await bought('2026-05-09', 'BIG SOFA STORE', -10_000)
    await bought('2026-09-01', 'BIG SOFA STORE', -90_000)
    const { things } = await call('get_big_things', { year: 2026 })
    expect(things.map((one) => [one.name, one.date])).toEqual([
      ['Big Screen Store', '2026-03-03'],
      ['Big Sofa Store', '2026-05-01'],
    ])
  })

  it('sees one given back in the new year', async () => {
    ctx.setNow(new Date('2026-02-17T18:00:00Z'))
    await bought('2025-12-20', 'BIG SCREEN STORE', 60_000)
    await bought('2026-01-05', 'BIG SCREEN STORE', -60_000)
    expect(await names(2025)).toEqual([])
  })

  it('leaves out bills, whether found by words or by category, though not a cart that shares the name', async () => {
    const { id: loans } = await call('create_category', { name: 'Loans', kind: 'expense' })
    const bill = { cadence: 'month' as const, anchorDate: '2026-12-01' }
    await call('create_bill', {
      ...bill,
      name: 'Car',
      amountCents: 33_000,
      matchPattern: 'acme insurance',
    })
    await call('create_bill', { ...bill, name: 'Loan', amountCents: 70_000, categoryId: loans })
    await call('create_bill', {
      ...bill,
      name: 'Club',
      amountCents: 6_500,
      matchPattern: 'big club',
      cadence: 'year',
    })
    // The price moved since.
    await bought('2026-02-03', 'ACME INSURANCE', 22_500)
    const paid = await bought('2026-02-05', 'PAYMENT TO THE BANK', 70_000)
    await ctx.db.query('UPDATE transactions SET category_id = $2 WHERE id = $1', [paid, loans])
    await bought('2026-02-06', 'BIG CLUB', 31_000)
    expect(await names()).toEqual(['Big Club'])
  })
})
