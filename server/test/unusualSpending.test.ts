// Holiday and one-off spending read from stored transactions through
// get_unusual_spending; the comparison itself is in holidays.test.ts. Every
// name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { holidaysToReview } from '../src/domain/unusualSpending.js'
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

  it('counts no card interest or bank fee as holiday or one-off spending', async () => {
    const shopping = await call('create_category', { name: 'Shopping' })
    const charges = await call('create_category', { name: 'Charges' })
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await everydayShops(accountId, '2026-09-01', 20)
    await everydayShops(accountId, '2026-11-20', 9, 12_000)
    await call('create_rule', { pattern: 'acme', field: 'description', categoryId: shopping.id })
    const before = await call('get_unusual_spending')
    for (const [name, amountCents] of [
      ['PURCHASE INTEREST CHARGE', 88_800],
      ['ATM FEE', 300],
    ] as const) {
      const id = await insertBankTransaction(ctx.db, accountId, {
        ...{ date: '2026-12-17', name, amountCents, primary: 'BANK_FEES' },
      })
      await call('update_transaction', { id, categoryId: charges.id })
    }
    expect(await call('get_unusual_spending')).toEqual(before)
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
