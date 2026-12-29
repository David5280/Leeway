// Money in from outside: a transfer with no other side in any account Leeway
// knows, read through get_outside_money. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { recategorize } from '../src/domain/categorize.js'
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
  // Today is Nov 17, 2026.
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})

let checking: string
let savings: string
beforeEach(async () => {
  await resetData(ctx.db)
  checking = (await insertBankAccount(ctx.db)).accountId
  savings = (await insertBankAccount(ctx.db, { subtype: 'savings' })).accountId
  await call('create_category', {
    ...{ name: 'Moves', kind: 'transfer' },
    providerCategories: ['TRANSFER_IN', 'TRANSFER_OUT'],
  })
})

const YEAR = { start: '2026-01-01', end: '2026-12-31' }

/** Money in, as the bank codes a transfer. */
const arrives = (date: string, amountCents: number, accountId = checking) =>
  insertBankTransaction(ctx.db, accountId, {
    ...{ date, name: 'DEPOSIT', amountCents: -amountCents },
    ...{ primary: 'TRANSFER_IN', detailed: 'TRANSFER_IN_DEPOSIT' },
  })

const leaves = (date: string, amountCents: number, accountId: string) =>
  insertBankTransaction(ctx.db, accountId, {
    ...{ date, name: 'TRANSFER', amountCents },
    ...{ primary: 'TRANSFER_OUT', detailed: 'TRANSFER_OUT_ACCOUNT_TRANSFER' },
  })

describe('get_outside_money', () => {
  it('is nothing with nothing to read', async () => {
    expect(await call('get_outside_money', YEAR)).toEqual({ totalCents: 0, count: 0, biggest: [] })
  })

  it('counts what no known account sent, the most first', async () => {
    await arrives('2026-04-14', 500_000)
    await arrives('2026-06-02', 1_600_000)
    // From savings, a day later: only the owner's own money moving.
    await leaves('2026-07-01', 80_000, savings)
    await arrives('2026-07-02', 80_000)
    // Money out, however it is filed, came from nowhere.
    await leaves('2026-08-01', 60_000, checking)
    await recategorize(ctx.db)
    const outside = await call('get_outside_money', YEAR)
    expect(outside).toMatchObject({ totalCents: 2_100_000, count: 2 })
    expect(outside.biggest.map((one) => [one.date, one.amountCents])).toEqual([
      ['2026-06-02', -1_600_000],
      ['2026-04-14', -500_000],
    ])
  })

  it('leaves out income, and anything outside the dates', async () => {
    const pay = await call('create_category', { name: 'Pay', kind: 'income' })
    const id = await arrives('2026-05-01', 300_000)
    await arrives('2025-12-31', 100_000)
    await arrives('2026-12-31', 7_000)
    await recategorize(ctx.db)
    await call('update_transaction', { id, categoryId: pay.id })
    expect(await call('get_outside_money', YEAR)).toMatchObject({ totalCents: 7_000, count: 1 })
  })

  it('lists five at most, and counts them all', async () => {
    for (let day = 1; day <= 7; day++) await arrives(`2026-03-0${day}`, day * 10_000)
    await recategorize(ctx.db)
    const outside = await call('get_outside_money', YEAR)
    expect(outside).toMatchObject({ totalCents: 280_000, count: 7 })
    expect(outside.biggest.map((one) => one.amountCents)).toEqual([
      -70_000, -60_000, -50_000, -40_000, -30_000,
    ])
  })
})
