// Money in and out on the Accounts dashboard: pay counts in the period it
// pays for, and a transfer counts only when its other side is not shown.
// Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { moneyInAndOut } from '../src/domain/accountFlows.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

// The test clock reads Tue, Nov 17, 2026, in UTC.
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

/** Each period's money in and out, oldest first, for the accounts picked (every one by default). */
async function flowsOf(accountIds: string[] = []) {
  const { flows } = await call('summarize_accounts', { accountIds })
  return flows.map((flow) => [flow.start, flow.inCents, flow.outCents])
}

describe('pay in a paycheck period', () => {
  beforeEach(async () => {
    await call('update_settings', {
      period: { kind: 'paycheck', frequency: 'biweekly', anchorDate: '2026-11-13' },
    })
  })

  it('counts a paycheck paid a day early in the period it pays for', async () => {
    // The Nov 13 paycheck landed on Thursday, Nov 12, as one did before Thanksgiving.
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertPaychecks(
      ctx.db,
      accountId,
      BIWEEKLY.map((day) => (day === '2026-11-13' ? '2026-11-12' : day)),
      210_000,
    )
    const pay = await call('create_category', { name: 'Paycheck', kind: 'income' })
    await ctx.db.query('UPDATE transactions SET category_id = $1', [pay.id])
    // Spending keeps the period's own days: Nov 12 is the period before.
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-12',
      name: 'CORNER CAFE',
      amountCents: 1_500,
      primary: 'FOOD_AND_DRINK',
    })
    expect((await flowsOf()).slice(-2)).toEqual([
      ['2026-10-30', 210_000, 1_500],
      ['2026-11-13', 210_000, 0],
    ])
  })
})

describe('transfers', () => {
  /** Checking paying the card $500, with a $40 purchase on the card; both ids. */
  async function cardPaidFromChecking() {
    const { accountId: checking } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const { accountId: card } = await insertBankAccount(ctx.db, { type: 'credit' })
    const payment = { name: 'CARD PAYMENT', detailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' }
    await insertBankTransaction(ctx.db, checking, {
      ...payment,
      date: '2026-11-05',
      amountCents: 50_000,
    })
    await insertBankTransaction(ctx.db, card, {
      ...payment,
      date: '2026-11-06',
      amountCents: -50_000,
    })
    await insertBankTransaction(ctx.db, card, {
      date: '2026-11-07',
      name: 'BOOKS',
      amountCents: 4_000,
    })
    const moved = await call('create_category', { name: 'Card payment', kind: 'transfer' })
    await ctx.db.query('UPDATE transactions SET category_id = $1 WHERE name = $2', [
      moved.id,
      'CARD PAYMENT',
    ])
    return { checking, card }
  }

  it('leaves out a card payment when both sides are shown', async () => {
    const { checking, card } = await cardPaidFromChecking()
    expect((await flowsOf()).at(-1)).toEqual(['2026-11-01', 0, 4_000])
    expect((await flowsOf([checking, card])).at(-1)).toEqual(['2026-11-01', 0, 4_000])
  })

  it('counts a card payment as money out of checking when only checking is shown', async () => {
    const { checking, card } = await cardPaidFromChecking()
    expect((await flowsOf([checking])).at(-1)).toEqual(['2026-11-01', 0, 50_000])
    // And as money in to the card when only the card is.
    expect((await flowsOf([card])).at(-1)).toEqual(['2026-11-01', 50_000, 4_000])
  })

  it('counts a transfer whose other side was never found', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertBankAccount(ctx.db, { subtype: 'savings' })
    await insertBankTransaction(ctx.db, checking, {
      date: '2026-11-03',
      name: 'ONLINE TRANSFER',
      amountCents: 35_000,
    })
    const moved = await call('create_category', { name: 'Transfer', kind: 'transfer' })
    await ctx.db.query('UPDATE transactions SET category_id = $1', [moved.id])
    expect((await flowsOf([checking])).at(-1)).toEqual(['2026-11-01', 0, 35_000])
    expect((await flowsOf()).at(-1)).toEqual(['2026-11-01', 0, 0])
  })

  it('counts only what was spent when the accounts shown moved nothing', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertBankAccount(ctx.db, { subtype: 'savings' })
    await insertBankTransaction(ctx.db, checking, {
      date: '2026-11-04',
      name: 'CAFE',
      amountCents: 900,
    })
    expect((await flowsOf([checking])).at(-1)).toEqual(['2026-11-01', 0, 900])
  })

  it('reads nothing for no ranges', async () => {
    expect(await moneyInAndOut(ctx.db, [], true, { ids: [], every: false })).toEqual([])
  })
})
