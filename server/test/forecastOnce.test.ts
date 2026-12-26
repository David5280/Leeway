// Every dollar of a usual month lands in the months ahead once: for each kind
// of money an owner has, $100 a month more of it moves what is free by $100
// (or by nothing, where something already holds it), on the plan and on the
// usual pace. A kind left out, or counted in two places, fails here. Read from
// stored data through get_horizon. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'
import { monthlyOf } from '../src/domain/pay/ownPay.js'
import { daysBetween } from '../src/lib/dates.js'
import { DAYS_PER_MONTH } from '../src/lib/periods.js'

const TODAY = '2026-11-17'
/** The days a usual month is read from: since the first paycheck, with none of the holidays in them. */
const USUAL_DAYS = daysBetween(BIWEEKLY[0]!, TODAY)
/** One payment in each month of them. */
const MONTHS = ['2026-09', '2026-10', '2026-11']

const PAYCHECK = 400_000
/** $100 a month more. */
const MORE = 10_000
/** Budgets are kept in whole dollars a paycheck, and a month is not a whole number of days. */
const CLOSE_CENTS = 110

describe('the months ahead', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)
  let checking: string
  let card: string
  let ids: Record<'groceries' | 'fun' | 'insurance' | 'fees' | 'moved', string>

  const fileUnder = (id: string, categoryId: string) =>
    ctx.db.query('UPDATE transactions SET category_id = $2 WHERE id = $1', [id, categoryId])

  /** An amount spent each month, so many cents of it a month over the usual days. */
  async function spendMonthly(
    accountId: string,
    name: string,
    categoryId: string,
    monthlyCents: number,
    detailed: string | null = null,
  ) {
    const each = Math.round((monthlyCents * USUAL_DAYS) / DAYS_PER_MONTH / MONTHS.length)
    for (const month of MONTHS) {
      const date = `${month}-08`
      const id = await insertBankTransaction(ctx.db, accountId, {
        ...{ date, name, amountCents: each, detailed },
        primary: detailed && 'BANK_FEES',
      })
      await fileUnder(id, categoryId)
    }
  }

  const bill = (
    name: string,
    amountCents: number,
    categoryId: string,
    accountId: string | null = null,
  ) =>
    ctx.db.query(
      `INSERT INTO bills (name, amount_cents, cadence, anchor_date, category_id, account_id, match_pattern)
       VALUES ($1, $2, 'month', '2026-12-01', $3, $4, lower($1))`,
      [name, amountCents, categoryId, accountId],
    )

  /** What the plan and a usual month leave free. */
  async function free() {
    const { facts, usual } = (await call('get_horizon')).ahead!
    return { plan: facts.monthlyCents, usual: usual!.monthlyCents }
  }

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date(`${TODAY}T18:00:00Z`))
    checking = (await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 300_000 }))
      .accountId
    card = (
      await insertBankAccount(ctx.db, { name: 'Acme Card', type: 'credit', balanceCents: 500_000 })
    ).accountId
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date,
         minimum_payment_cents, last_statement_balance_cents, interest_charged_cents)
       VALUES ($1, 'credit', '2026-11-20', 15000, 500000, 10000)`,
      [card],
    )
    await call('update_account', { id: card, aprPercent: 24 })
    await insertPaychecks(ctx.db, checking, BIWEEKLY, PAYCHECK)
    const category = async (name: string, budgetCents: number | null, kind = 'expense') =>
      (await call('create_category', { name, budgetCents, kind })).id
    ids = {
      groceries: await category('Groceries', 60_000),
      fun: await category('Fun', null),
      insurance: await category('Insurance', null),
      fees: await category('Fees', 20_000),
      moved: await category('Moved', null, 'transfer'),
    }
    await ctx.db.query(`UPDATE categories SET provider_categories = '{BANK_FEES}' WHERE id = $1`, [
      ids.fees,
    ])
    await bill('Rent', 150_000, ids.insurance)
    await spendMonthly(checking, 'Corner Store', ids.groceries, 50_000)
  })

  it('add up: pay, less the bills, less what the budgets hold or a usual month spends', async () => {
    const { plan, usual } = await free()
    const pay = monthlyOf(PAYCHECK, 'biweek')
    // The Fees budget is $200, and $100 of it is the card's interest, which the payoff charges itself.
    expect(Math.abs(plan - (pay - 150_000 - 60_000 - (20_000 - 10_000)))).toBeLessThan(CLOSE_CENTS)
    expect(Math.abs(usual - (pay - 150_000 - 50_000))).toBeLessThan(CLOSE_CENTS)
  })

  it.each<[string, { plan: number; usual: number }, () => Promise<unknown>]>([
    ['a bill paid from checking', { plan: MORE, usual: MORE }, () => bill('Gym', MORE, ids.fun)],
    [
      'a bill on a card, with no budget for it',
      { plan: MORE, usual: MORE },
      () => bill('Car insurance', MORE, ids.insurance, card),
    ],
    [
      'a bill on a card that a budget already holds',
      { plan: 0, usual: MORE },
      () => bill('Meal kit', MORE, ids.groceries, card),
    ],
    [
      'spending with no budget, which the budgets have to leave room for',
      { plan: 0, usual: MORE },
      () => spendMonthly(card, 'Arcade', ids.fun, MORE),
    ],
    [
      'spending a budget holds',
      { plan: 0, usual: MORE },
      () => spendMonthly(card, 'Big Market', ids.groceries, MORE),
    ],
    [
      'card interest, which the payoff charges itself',
      { plan: 0, usual: 0 },
      () => spendMonthly(card, 'INTEREST CHARGE', ids.fees, MORE, 'BANK_FEES_INTEREST_CHARGE'),
    ],
    [
      'any other fee',
      { plan: 0, usual: MORE },
      () => spendMonthly(checking, 'SERVICE FEE', ids.fees, MORE, 'BANK_FEES_OTHER_BANK_FEES'),
    ],
    [
      'money moved to an account of their own',
      { plan: 0, usual: 0 },
      () => spendMonthly(checking, 'Online Transfer', ids.moved, MORE),
    ],
  ])('count %s once', async (_, expected, spend) => {
    const before = await free()
    await spend()
    const after = await free()
    expect(Math.abs(before.plan - after.plan - expected.plan)).toBeLessThan(CLOSE_CENTS)
    expect(Math.abs(before.usual - after.usual - expected.usual)).toBeLessThan(CLOSE_CENTS)
  })

  it('count a bill once however many times it has been paid', async () => {
    await bill('Gym', MORE, ids.fun)
    const tracked = await free()
    for (const month of MONTHS) {
      const paid = { date: `${month}-01`, name: 'GYM', amountCents: MORE }
      await fileUnder(await insertBankTransaction(ctx.db, checking, paid), ids.fun)
    }
    expect(await free()).toEqual(tracked)
  })
})
