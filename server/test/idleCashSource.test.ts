// Reading idle cash's inputs (idleCashSource.ts) and get_idle_cash end to
// end: checking, payday and the bills due by then as the cash flow reads
// them (so never an overdraft line), card balances kept back, bill payments
// out of typical spending, and nothing said without a known balance, payday
// or spending to go by.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Account } from '../src/domain/accounts.js'
import { anyOverdrawn, cardsOwed, dailySpend, isTight } from '../src/domain/idleCashSource.js'
import { getFinancialProfile } from '../src/domain/profile/profile.js'
import { getSettings, settingsSchema } from '../src/domain/settings.js'
import { addDays, todayIn, type IsoDate } from '../src/lib/dates.js'
import { perMonth } from '../src/lib/periods.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

/** A counted checking account holding $100, with no available balance from the bank. */
const account = (fields: Partial<Account> = {}): Account =>
  ({
    id: 'a1',
    name: 'Checking',
    type: 'depository',
    subtype: 'checking',
    kind: 'checking',
    kindChoice: null,
    balanceCents: 10_000,
    availableCents: null,
    hidden: false,
    unsharedAt: null,
    ...fields,
  }) as Account

const card = (balanceCents: number, fields: Partial<Account> = {}) =>
  account({ type: 'credit', subtype: 'credit card', kind: 'credit_card', balanceCents, ...fields })

describe('cardsOwed', () => {
  it('adds up what counted cards owe, and nothing for one in credit', () => {
    const cards = [
      card(40_000),
      card(10_000),
      card(-5_000),
      card(0, { balanceCents: null }),
      card(900_000, { hidden: true }),
      card(900_000, { unsharedAt: '2026-11-01' }),
      account({ balanceCents: 900_000 }),
    ]
    expect(cardsOwed(cards)).toBe(50_000)
  })
})

describe('dailySpend', () => {
  it('spreads the typical month of everyday spending over an average month', () => {
    // $3,043.75 a month over 30.4375 days is $100 a day.
    expect(dailySpend(304_375)).toBe(10_000)
    expect(dailySpend(0)).toBe(0)
  })

  it('is unknown with too little history', () => {
    expect(dailySpend(null)).toBeNull()
  })
})

describe('anyOverdrawn', () => {
  const settings = settingsSchema.parse({})

  it('reads the overdrawn alert: either balance below zero on a bank account still shared', () => {
    expect(anyOverdrawn([account()], settings)).toBe(false)
    expect(anyOverdrawn([account({ balanceCents: -1 })], settings)).toBe(true)
    expect(anyOverdrawn([account({ availableCents: -500 })], settings)).toBe(true)
    // A card's balance is what is owed, never an overdraft; an old balance is not current.
    expect(anyOverdrawn([card(-100)], settings)).toBe(false)
    expect(anyOverdrawn([account({ balanceCents: -1, unsharedAt: '2026-11-01' })], settings)).toBe(
      false,
    )
    // A low balance is a warning, not an overdraft.
    expect(anyOverdrawn([account({ balanceCents: 1 })], settings)).toBe(false)
  })
})

describe('isTight', () => {
  /** $1 left of the budgets, no paycheck plan, and the bills covered. */
  const room = { shortfallCents: 0, planLeftCents: null, budgetLeftCents: 100 }

  it('is tight when the cash flow is short of the bills by payday', () => {
    expect(isTight(room)).toBe(false)
    expect(isTight({ ...room, shortfallCents: 1 })).toBe(true)
  })

  it('is tight when the spending limit is reached or passed, the plan setting it before the budgets', () => {
    expect(isTight({ ...room, budgetLeftCents: 0 })).toBe(true)
    expect(isTight({ ...room, planLeftCents: -1 })).toBe(true)
    expect(isTight({ ...room, planLeftCents: 1, budgetLeftCents: -1 })).toBe(false)
    // With no limit there is nothing to be spent past.
    expect(isTight({ ...room, budgetLeftCents: null })).toBe(false)
  })
})

describe('get_idle_cash', () => {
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

  /** A paycheck every other Friday, so the next payday, Nov 27, is known. */
  const paidBiweekly = () =>
    call('update_settings', {
      period: { kind: 'paycheck', frequency: 'biweekly', anchorDate: '2026-11-13' },
    })

  /** $50 spent every day from `from` up to `until` (today by default), so any stretch reads $50 a day. */
  async function spendDaily(accountId: string, from: IsoDate, until = todayIn('UTC', ctx.now())) {
    for (let date = from; date < until; date = addDays(date, 1)) {
      await insertBankTransaction(ctx.db, accountId, { date, name: 'GROCER', amountCents: 5_000 })
    }
  }

  /**
   * Checking holding `balance` (null when the bank gives none), with $50
   * spent every day from Aug 1: the typical month's 91 days before Nov 17
   * (from Aug 18) hold $4,550, $50 a day.
   */
  async function checking(balanceCents: number | null) {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents })
    await spendDaily(accountId, '2026-08-01')
    return accountId
  }

  const fileUnder = (transactionId: string, categoryId: string) =>
    ctx.db.query('UPDATE transactions SET category_id = $1 WHERE id = $2', [
      categoryId,
      transactionId,
    ])

  it('suggests the spare cash, with the rate it assumes', async () => {
    await paidBiweekly()
    await checking(1_500_000)
    // Needed: $500 of spending over 10 days and a $700 cushion (14 days at $50).
    expect(await call('get_idle_cash')).toEqual({
      suggested: true,
      reason: null,
      checkingCents: 1_500_000,
      billsCents: 0,
      spendingCents: 50_000,
      cardsOwedCents: 0,
      cushionCents: 70_000,
      neededCents: 120_000,
      roundedOffCents: 0,
      idleCents: 1_380_000,
      apyPercent: 4,
      yearlyInterestCents: 55_200,
      nextPayday: '2026-11-27',
    })
  })

  it('says nothing with no payday found, even with a bill due on the day it stands in for', async () => {
    // $4,000 on Nov 28 and $2,000 of rent on Dec 1, the budget month's end:
    // moving money now could overdraw on the 1st.
    ctx.setNow(new Date('2026-11-28T18:00:00Z'))
    await checking(400_000)
    await call('create_bill', {
      name: 'Rent',
      amountCents: 200_000,
      cadence: 'month',
      anchorDate: '2026-12-01',
    })
    expect(await call('get_idle_cash')).toMatchObject({
      suggested: false,
      reason: 'no_payday',
      idleCents: 0,
    })
  })

  it('holds back spending to the next paycheck when today’s is still pending', async () => {
    ctx.setNow(new Date('2026-11-20T18:00:00Z'))
    const accountId = await checking(1_000_000)
    const deposit = (date: string, name: string, amountCents: number, pending = false) =>
      insertBankTransaction(ctx.db, accountId, { date, name, amountCents, pending })
    for (const date of ['2026-09-11', '2026-09-25', '2026-10-09', '2026-10-23', '2026-11-06'])
      await deposit(date, 'ACME PAYROLL', -250_000)
    // Today's paycheck is still pending; $30 from Etsy lands on the 22nd each month.
    await deposit('2026-11-20', 'ACME PAYROLL', -250_000, true)
    for (const date of ['2026-08-22', '2026-09-22', '2026-10-22'])
      await deposit(date, 'ETSY PAYOUT', -3_000)
    await call('create_bill', {
      name: 'Rent',
      amountCents: 200_000,
      cadence: 'month',
      anchorDate: '2026-12-01',
    })
    // Rent on Dec 1 and 14 days of spending to the paycheck on Dec 4, as the cash flow reads it.
    expect(await call('get_idle_cash')).toMatchObject({
      nextPayday: '2026-12-04',
      billsCents: 200_000,
      spendingCents: 70_000,
    })
    const flow = await call('get_cash_flow')
    expect(flow).toMatchObject({ nextPayday: '2026-12-04', billsDueCents: 200_000 })
  })

  it('says nothing when only money from a person comes in regularly', async () => {
    const accountId = await checking(1_500_000)
    for (const date of ['2026-08-03', '2026-09-03', '2026-10-03', '2026-11-03']) {
      await insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'Zelle payment from Jane Doughty',
        amountCents: -200_000,
      })
    }
    expect(await call('get_idle_cash')).toMatchObject({ suggested: false, reason: 'no_payday' })
  })

  it('leaves a bill due on payday itself to that paycheck', async () => {
    await paidBiweekly()
    await checking(1_500_000)
    await call('create_bill', {
      name: 'Rent',
      amountCents: 200_000,
      cadence: 'month',
      anchorDate: '2026-11-27',
    })
    expect(await call('get_idle_cash')).toMatchObject({
      billsCents: 0,
      idleCents: 1_380_000,
    })
  })

  it('says no balance is known when the bank gives checking none', async () => {
    await paidBiweekly()
    await checking(null)
    expect(await call('get_idle_cash')).toMatchObject({
      suggested: false,
      reason: 'no_balance',
      checkingCents: 0,
      idleCents: 0,
    })
  })

  it('never counts an overdraft line as cash', async () => {
    await paidBiweekly()
    const accountId = await checking(100_000)
    await ctx.db.query('UPDATE accounts SET available_cents = 900000 WHERE id = $1', [accountId])
    expect(await call('get_idle_cash')).toMatchObject({
      checkingCents: 100_000,
      suggested: false,
      reason: 'not_enough_extra',
    })
  })

  it('keeps what a counted card owes in checking', async () => {
    await paidBiweekly()
    await checking(500_000)
    await insertBankAccount(ctx.db, {
      type: 'credit',
      subtype: 'credit card',
      balanceCents: 400_000,
    })
    // A hidden card is left out, as everywhere else.
    await insertBankAccount(ctx.db, {
      type: 'credit',
      subtype: 'credit card',
      balanceCents: 9_000_000,
      hidden: true,
    })
    expect(await call('get_idle_cash')).toMatchObject({
      cardsOwedCents: 400_000,
      suggested: false,
      reason: 'not_enough_extra',
    })
  })

  it('says nothing when the history shows no spending at all', async () => {
    await paidBiweekly()
    const accountId = await checking(500_000)
    // Every purchase filed as a transfer, as card payments sometimes are.
    const transfers = await call('create_category', { name: 'Card payments', kind: 'transfer' })
    await ctx.db.query('UPDATE transactions SET category_id = $1 WHERE account_id = $2', [
      transfers.id,
      accountId,
    ])
    expect(await call('get_idle_cash')).toMatchObject({
      suggested: false,
      reason: 'no_spending_history',
    })
  })

  it('takes bill payments out of everyday spending, as the bills are counted on their own', async () => {
    await paidBiweekly()
    const accountId = await checking(1_500_000)
    const housing = await call('create_category', { name: 'Housing', kind: 'expense' })
    for (const date of ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01']) {
      const paid = await insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'PARKVIEW APTS RENT',
        amountCents: 200_000,
      })
      await fileUnder(paid, housing.id)
    }
    await call('create_bill', {
      name: 'Rent',
      amountCents: 200_000,
      cadence: 'month',
      anchorDate: '2026-12-01',
      matchPattern: 'parkview',
    })
    // Still $50 a day: the rent comes out of the average.
    expect(await call('get_idle_cash')).toMatchObject({ spendingCents: 50_000, billsCents: 0 })
    // The same everyday spending the profile and the paycheck split read: $4,550 over 91 days.
    const { monthly } = await getFinancialProfile(ctx.db, await getSettings(ctx.db), '2026-11-17')
    expect(monthly.everydaySpendingCents).toBe(perMonth(455_000, 91))
    // Beside it, a month of rent as it is now.
    expect(monthly.spendingCents).toBe(perMonth(455_000, 91) + 200_000)
  })

  /** A bill matched by `matchPattern`, and its payments filed under an expense category. */
  async function billPaidAs(
    accountId: string,
    bill: { name: string; amountCents: number; cadence: string; anchorDate: string },
    matchPattern: string,
    payments: [date: string, name: string, cents: number][],
  ) {
    const category = await call('create_category', {
      name: `${bill.name} spending`,
      kind: 'expense',
    })
    for (const [date, name, amountCents] of payments) {
      await fileUnder(
        await insertBankTransaction(ctx.db, accountId, { date, name, amountCents }),
        category.id,
      )
    }
    return call('create_bill', { ...bill, matchPattern })
  }

  it('keeps shopping that only shares a short pattern with a bill in everyday spending', async () => {
    // $4,000 in checking, $50 a day, and four $725 Costco trips in September and October.
    await paidBiweekly()
    const accountId = await checking(400_000)
    const groceries = await call('create_category', { name: 'Groceries', kind: 'expense' })
    for (const month of ['09', '10']) {
      for (const day of ['04', '11', '18', '25']) {
        const date = `2026-${month}-${day}`
        const trip = { date, name: 'COSTCO WHSE', amountCents: 72_500 }
        await fileUnder(await insertBankTransaction(ctx.db, accountId, trip), groceries.id)
      }
    }
    // $4,550 + $5,800 over 91 days: $113.74 a day, so $1,138 until payday and a $1,593 cushion.
    const before = await call('get_idle_cash')
    expect(before).toMatchObject({
      spendingCents: 113_800,
      cushionCents: 159_300,
      idleCents: 120_000,
    })

    // A $65 yearly membership matched by "costco" changes nothing.
    await call('create_bill', {
      name: 'Costco membership',
      amountCents: 6_500,
      cadence: 'year',
      anchorDate: '2026-09-15',
      matchPattern: 'costco',
    })
    expect(await call('get_idle_cash')).toEqual(before)
  })

  it('takes a bill paid a little above its amount out only up to that amount', async () => {
    await paidBiweekly()
    const accountId = await checking(1_500_000)
    const rent = { name: 'Rent', amountCents: 150_000, cadence: 'month', anchorDate: '2026-12-01' }
    const paid = ['2026-09-01', '2026-10-01', '2026-11-01'].map(
      (date): [string, string, number] => [date, 'PARKVIEW APTS RENT', 156_000],
    )
    await billPaidAs(accountId, rent, 'parkview', paid)
    // The $60 over each month stays: $4,550 + $180 over 91 days is $51.98 a day.
    expect(await call('get_idle_cash')).toMatchObject({ spendingCents: 52_000 })
  })

  it('keeps a payment far above a bill in typical spending', async () => {
    await paidBiweekly()
    const accountId = await checking(1_500_000)
    const rent = { name: 'Rent', amountCents: 150_000, cadence: 'month', anchorDate: '2026-12-01' }
    await billPaidAs(accountId, rent, 'parkview', [['2026-10-01', 'PARKVIEW APTS RENT', 180_000]])
    // $4,550 + $1,800 over 91 days is $69.78 a day.
    expect(await call('get_idle_cash')).toMatchObject({ spendingCents: 69_800 })
  })

  it('takes a varying bill out at what was paid, never more than its amount', async () => {
    await paidBiweekly()
    const accountId = await checking(1_500_000)
    const power = { name: 'Power', amountCents: 12_000, cadence: 'month', anchorDate: '2026-12-03' }
    const bill = await billPaidAs(accountId, power, 'xcel', [
      ['2026-09-03', 'XCEL ENERGY', 9_500],
      ['2026-10-03', 'XCEL ENERGY', 14_000],
      ['2026-11-03', 'XCEL ENERGY', 30_000],
    ])
    await ctx.db.query('UPDATE bills SET amount_varies = true WHERE id = $1', [bill.id])
    // Three months of a $120 bill take $360 of the $535 paid; $175 stays:
    // $4,725 over 91 days is $51.92 a day.
    expect(await call('get_idle_cash')).toMatchObject({ spendingCents: 52_000 })
  })

  it('reads tight when only an overdraft line would cover the bills by payday', async () => {
    await paidBiweekly()
    const accountId = await checking(100_000)
    await ctx.db.query('UPDATE accounts SET available_cents = 900000 WHERE id = $1', [accountId])
    await call('create_bill', {
      name: 'Rent',
      amountCents: 200_000,
      cadence: 'month',
      anchorDate: '2026-11-20',
    })
    expect(await call('get_idle_cash')).toMatchObject({ suggested: false, reason: 'tight' })
  })

  it('averages only the days the history covers, from its first day', async () => {
    await paidBiweekly()
    const { accountId } = await insertBankAccount(ctx.db, {
      subtype: 'checking',
      balanceCents: 1_500_000,
    })
    // History starts on Sep 1, so the stretch is 77 days, not 91: still $50 a day.
    await spendDaily(accountId, '2026-09-01')
    expect(await call('get_idle_cash')).toMatchObject({ spendingCents: 50_000 })
  })

  it('says nothing while another account is overdrawn', async () => {
    await paidBiweekly()
    await checking(1_500_000)
    await insertBankAccount(ctx.db, { subtype: 'savings', balanceCents: -2_000 })
    expect(await call('get_idle_cash')).toMatchObject({ suggested: false, reason: 'overdrawn' })
  })

  it('says nothing when the bills before payday outrun the cash', async () => {
    await paidBiweekly()
    await checking(50_000)
    await call('create_bill', {
      name: 'Rent',
      amountCents: 200_000,
      cadence: 'month',
      anchorDate: '2026-11-20',
    })
    expect(await call('get_idle_cash')).toMatchObject({ suggested: false, reason: 'tight' })
  })

  it('says nothing once the budgets are spent to exactly what they allow', async () => {
    await paidBiweekly()
    const { accountId } = await insertBankAccount(ctx.db, {
      subtype: 'checking',
      balanceCents: 1_500_000,
    })
    // Spending stops when this paycheck's period starts, so only the purchase below counts there.
    await spendDaily(accountId, '2026-08-01', '2026-11-13')
    const groceries = await call('create_category', {
      name: 'Groceries',
      kind: 'expense',
      budgetCents: 10_000,
    })
    // The month's budget, spread over this paycheck's period (from Nov 13).
    const { budgetedCents } = (await call('get_budget')).totals
    const bought = await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-14',
      name: 'CORNER MARKET',
      amountCents: budgetedCents - 1,
    })
    await fileUnder(bought, groceries.id)
    expect(await call('get_idle_cash')).toMatchObject({ suggested: true })

    await ctx.db.query('UPDATE transactions SET amount_cents = $1 WHERE id = $2', [
      budgetedCents,
      bought,
    ])
    expect(await call('get_idle_cash')).toMatchObject({ suggested: false, reason: 'tight' })
  })
})
