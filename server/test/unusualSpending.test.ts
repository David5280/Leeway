// Holiday and one-off spending: the comparison itself, then read from stored
// transactions through get_unusual_spending. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { compareHolidays, holidaysToReview } from '../src/domain/unusualSpending.js'
import { holidaysOf } from '../src/domain/usualSpending.js'
import { addDays } from '../src/lib/dates.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

describe('holidaysToReview', () => {
  it.each([
    ['2026-11-19', null],
    ['2026-11-20', '2026-11-20'],
    ['2026-12-26', '2026-11-20'],
    ['2027-03-26', '2026-11-20'],
    ['2027-03-27', null],
  ])('on %s looks at the holidays from %s', (today, start) => {
    expect(holidaysToReview(today)?.start ?? null).toBe(start)
  })
})

describe('compareHolidays', () => {
  const categories = [
    { id: 'gifts', name: 'Gifts', kind: 'expense' as const },
    { id: 'food', name: 'Food', kind: 'expense' as const },
    { id: 'gas', name: 'Gas', kind: 'expense' as const },
    { id: 'pay', name: 'Pay', kind: 'income' as const },
  ]
  const total = (categoryId: string, amountCents: number) => ({ categoryId, amountCents, count: 1 })
  /** 36 days of holidays against 28 usual days of $280 on food and $56 on gas. */
  const compare = (today: string, spent: ReturnType<typeof total>[]) =>
    compareHolidays({
      season: holidaysOf(2026),
      today,
      categories,
      spent,
      usual: { days: 28, totals: [total('food', 28_000), total('gas', 5_600)] },
      cadence: 'biweek',
    })

  it('sets each category beside as many usual days, most extra first', () => {
    const spent = [
      total('gifts', 80_000),
      total('food', 56_000),
      total('gas', 3_600),
      total('pay', -200_000),
    ]
    expect(compare('2026-12-26', spent)).toEqual({
      start: '2026-11-20',
      through: '2026-12-25',
      over: true,
      spentCents: 139_600,
      usualCents: 43_200,
      extraCents: 96_400,
      categories: [
        {
          categoryId: 'gifts',
          name: 'Gifts',
          spentCents: 80_000,
          usualCents: 0,
          extraCents: 80_000,
        },
        {
          categoryId: 'food',
          name: 'Food',
          spentCents: 56_000,
          usualCents: 36_000,
          extraCents: 20_000,
        },
      ],
      // $964 over the 329 days to the next ones, a paycheck every two weeks.
      next: { start: '2027-11-20', perPeriodCents: 4_102, cadence: 'biweek' },
    })
  })

  it('counts only the days so far while they are on', () => {
    // Ten days in, ten usual days of food are $100.
    expect(compare('2026-11-29', [total('food', 50_000)])).toMatchObject({
      through: '2026-11-29',
      over: false,
      usualCents: 12_000,
    })
  })

  it('says nothing when they cost little more than usual', () => {
    expect(compare('2026-12-26', [total('food', 60_000)])).toBeNull()
  })
})

describe('get_unusual_spending', () => {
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
    ctx.setNow(new Date('2026-12-26T18:00:00Z'))
  })

  /** A $30 shop every four days for `count` times from `start`, each at a different price. */
  async function everydayShops(accountId: string, start: string, count: number, cents = 3_000) {
    for (let i = 0; i < count; i++) {
      await insertBankTransaction(ctx.db, accountId, {
        date: addDays(start, i * 4),
        name: 'ACME STORE',
        amountCents: cents + ((i * 700) % 1_900),
      })
    }
  }

  it('has nothing to say before the first transaction', async () => {
    expect(await call('get_unusual_spending')).toEqual({ holidays: null, oneOffs: [] })
  })

  it('finds what the holidays cost over usual, and the one-off purchase', async () => {
    const shopping = await call('create_category', { name: 'Shopping' })
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await everydayShops(accountId, '2026-09-01', 20)
    await everydayShops(accountId, '2026-11-20', 9, 12_000)
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-10',
      name: 'BIG COUCH CO',
      amountCents: 90_000,
    })
    await call('create_rule', { pattern: 'couch', field: 'description', categoryId: shopping.id })
    await call('create_rule', { pattern: 'acme', field: 'description', categoryId: shopping.id })
    const { holidays, oneOffs } = await call('get_unusual_spending')
    expect(oneOffs).toEqual([expect.objectContaining({ date: '2026-11-10', amountCents: 90_000 })])
    // The couch came before the season and is no part of usual either.
    expect(holidays!.usualCents).toBeLessThan(40_000)
    expect(holidays!.extraCents).toBe(holidays!.spentCents - holidays!.usualCents)
    expect(holidays!.categories).toHaveLength(1)
    expect(holidays!.next.start).toBe('2027-11-20')
  })

  it('counts no tracked bill as holiday or one-off spending, even its first payment', async () => {
    const shopping = await call('create_category', { name: 'Shopping' })
    const loans = await call('create_category', { name: 'Loans' })
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await everydayShops(accountId, '2026-09-01', 20)
    await everydayShops(accountId, '2026-11-20', 9, 12_000)
    await call('create_rule', { pattern: 'acme', field: 'description', categoryId: shopping.id })
    const before = (await call('get_unusual_spending')).holidays!
    const id = await insertBankTransaction(ctx.db, accountId, {
      date: '2026-12-17',
      name: 'PAYMENT TO A FRIEND',
      amountCents: 77_700,
    })
    await call('update_transaction', { id, categoryId: loans.id })
    // Not tracked yet, it is out of the ordinary.
    const untracked = await call('get_unusual_spending')
    expect(untracked.oneOffs).toMatchObject([{ date: '2026-12-17' }])
    expect(untracked.holidays!.extraCents).toBe(before.extraCents + 77_700)
    // A bill with no pattern finds its payment by its category and exact amount.
    await call('create_bill', {
      ...{ name: 'Loan', amountCents: 77_700, cadence: 'month' },
      ...{ anchorDate: '2026-12-05', categoryId: loans.id },
    })
    expect(await call('get_unusual_spending')).toEqual({ holidays: before, oneOffs: [] })
  })

  it('compares nothing with too few usual days before the holidays', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await everydayShops(accountId, '2026-11-01', 14, 12_000)
    expect((await call('get_unusual_spending')).holidays).toBeNull()
  })

  it('leaves the holidays out once they are old news', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await everydayShops(accountId, '2026-09-01', 30, 12_000)
    ctx.setNow(new Date('2027-05-01T18:00:00Z'))
    expect(await call('get_unusual_spending')).toEqual({ holidays: null, oneOffs: [] })
  })
})
