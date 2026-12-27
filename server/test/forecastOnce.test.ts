// Every dollar of a usual month lands in the months ahead once: for each kind
// of money an owner has, $100 a month more of it moves what is free by $100
// (or by nothing, where something already holds it), on the plan and on the
// usual pace. A kind left out, or counted in two places, fails here. Read from
// stored data through get_horizon. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, everyDays, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'
import { billInputSchema, createBill } from '../src/domain/bills.js'
import { monthlyOf } from '../src/domain/pay/ownPay.js'
import { addDays, daysBetween } from '../src/lib/dates.js'
import { DAYS_PER_MONTH } from '../src/lib/periods.js'

const TODAY = '2026-11-17'
/** The days a usual month is read from: since the first paycheck, with none of the holidays in them. */
const USUAL_DAYS = daysBetween(BIWEEKLY[0]!, TODAY)
/** One payment in each month of them. */
const MONTHS = ['2026-09', '2026-10', '2026-11']

/** The bank's broader codes, by which each detailed one starts. */
const PRIMARY = ['BANK_FEES', 'TRANSFER_IN', 'TRANSFER_OUT']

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
  let savings: string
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
        primary: detailed && PRIMARY.find((code) => detailed.startsWith(code))!,
      })
      await fileUnder(id, categoryId)
    }
  }

  const bill = (
    name: string,
    amountCents: number,
    categoryId: string,
    accountId: string | null = null,
    cadence = 'month',
  ) =>
    ctx.db.query(
      `INSERT INTO bills (name, amount_cents, cadence, anchor_date, category_id, account_id, match_pattern)
       VALUES ($1, $2, $5, '2026-12-01', $3, $4, lower($1))`,
      [name, amountCents, categoryId, accountId, cadence],
    )

  /** Money moved out of checking each month, arriving in `to` when that is an account Leeway sees, and some of it back. */
  async function moveMonthly(monthlyCents: number, { back, to }: { back: number; to?: string }) {
    const code = (way: 'IN' | 'OUT') => `TRANSFER_${way}_ACCOUNT_TRANSFER`
    await spendMonthly(checking, 'Online Transfer', ids.moved, monthlyCents, code('OUT'))
    if (to) await spendMonthly(to, 'Online Transfer', ids.moved, -monthlyCents, code('IN'))
    if (back) await spendMonthly(checking, 'Transfer From', ids.moved, -back, code('IN'))
  }

  const buyOnce = async (date: string, name: string, amountCents: number) =>
    fileUnder(await insertBankTransaction(ctx.db, card, { date, name, amountCents }), ids.fun)

  /** $100 a month more, charged all at once inside the usual days; answers the saving it suggests. */
  async function annualFee() {
    const fee = { date: '2026-09-20', name: 'ACME CLUB ANNUAL FEE', amountCents: 12 * MORE }
    await fileUnder(await insertBankTransaction(ctx.db, card, fee), ids.fun)
    return (await call('list_sinking_funds')).suggestions[0]!
  }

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
    savings = (await insertBankAccount(ctx.db, { name: 'Acme Savings', subtype: 'savings' }))
      .accountId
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
      'a bill paid from checking that a budget already holds',
      { plan: 0, usual: MORE },
      () => bill('Power', MORE, ids.groceries, checking),
    ],
    [
      'a bill that swings with the season, at its average whatever the next one is',
      { plan: MORE, usual: MORE },
      async () => {
        const power = {
          name: 'Power',
          matchPattern: 'power',
          amountCents: 3 * MORE,
          averageCents: MORE,
        }
        await call('create_bill', { ...power, cadence: 'month', anchorDate: '2026-12-01' })
      },
    ],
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
      'money moved to another account of their own',
      { plan: 0, usual: 0 },
      () => moveMonthly(MORE, { back: 0, to: savings }),
    ],
    [
      'money sent to an account Leeway cannot see',
      { plan: 0, usual: MORE },
      () => moveMonthly(MORE, { back: 0 }),
    ],
    [
      'money sent there and brought back',
      { plan: 0, usual: 0 },
      () => moveMonthly(MORE, { back: MORE }),
    ],
    [
      'a bill whose payments are filed as moved',
      { plan: MORE, usual: MORE },
      async () => {
        await bill('Boat loan', MORE, ids.insurance)
        await spendMonthly(checking, 'BOAT LOAN', ids.moved, MORE)
      },
    ],
    [
      'money the bank says went to savings',
      { plan: 0, usual: 0 },
      () => spendMonthly(checking, 'To Savings', ids.moved, MORE, 'TRANSFER_OUT_SAVINGS'),
    ],
    [
      'a yearly cost saved for',
      { plan: MORE, usual: MORE },
      () =>
        call('add_sinking_fund', {
          ...{ name: 'Club', amountCents: 12 * MORE, cadence: 'year', dueDate: '2027-06-01' },
        }),
    ],
    ['a yearly charge that fell in the usual days', { plan: 0, usual: MORE }, () => annualFee()],
    [
      'the same charge once it is saved for',
      { plan: MORE, usual: MORE },
      async () => {
        const { name, amountCents, cadence, dueDate, key } = await annualFee()
        await call('add_sinking_fund', { name, amountCents, cadence, dueDate, sourceKey: key })
      },
    ],
    [
      'the same charge when the owner says it is no yearly cost',
      { plan: 0, usual: (12 * MORE * DAYS_PER_MONTH) / USUAL_DAYS },
      async () => call('dismiss_sinking_fund', { key: (await annualFee()).key }),
    ],
    [
      'a tracked bill that comes round slowly, saved for as well',
      { plan: MORE, usual: MORE },
      async () => {
        await bill('Water', 3 * MORE, ids.insurance, null, 'quarter')
        const { bills } = await call('list_bills')
        const water = bills.find((one) => one.name === 'Water')!
        await call('add_sinking_fund', { billId: water.id })
      },
    ],
  ])('count %s once', async (_, expected, spend) => {
    const before = await free()
    await spend()
    const after = await free()
    expect(Math.abs(before.plan - after.plan - expected.plan)).toBeLessThan(CLOSE_CENTS)
    expect(Math.abs(before.usual - after.usual - expected.usual)).toBeLessThan(CLOSE_CENTS)
  })

  it('count a big purchase as its share of the year, whether or not the usual days hold it', async () => {
    // A year of history, so there is a year of big purchases to go by.
    await buyOnce('2025-11-01', 'Kiosk', 100)
    const before = await free()
    await buyOnce('2026-10-20', 'Sofa House', 12 * MORE)
    const inUsualDays = await free()
    await buyOnce('2026-04-20', 'Bike Barn', 12 * MORE)
    const earlier = await free()
    expect(before.usual - inUsualDays.usual).toBe(MORE)
    expect(inUsualDays.usual - earlier.usual).toBe(MORE)
    // No budget holds them, so the plan does not move.
    expect(earlier.plan).toBe(before.plan)
  })

  it('count what the holidays cost over usual at a twelfth, and what they brought in no other part', async () => {
    ctx.setNow(new Date('2026-12-27T18:00:00Z'))
    // Pay has gone on through the season, so there is a paycheck to plan from.
    await insertPaychecks(
      ctx.db,
      checking,
      everyDays(addDays(BIWEEKLY.at(-1)!, 14), 14, 3),
      PAYCHECK,
    )
    const parts = async () => (await call('get_horizon')).ahead!.usual!
    const before = await parts()
    const gift = { date: '2026-12-10', name: 'Toy Shop', amountCents: 12 * MORE }
    await fileUnder(await insertBankTransaction(ctx.db, card, gift), ids.fun)
    const after = await parts()
    const { holidays } = await call('get_unusual_spending')
    expect(after.yearlyCents - before.yearlyCents).toBe(Math.round(holidays!.extraCents / 12))
    expect(before.monthlyCents - after.monthlyCents).toBe(after.yearlyCents - before.yearlyCents)
  })

  it('go by the same living costs as retirement, the money in and out chart and what can be afforded', async () => {
    // A year of history, with a yearly fee and a big purchase in it.
    await buyOnce('2025-11-01', 'Kiosk', 100)
    await buyOnce('2026-04-20', 'Bike Barn', 12 * MORE)
    await annualFee()
    await call('update_settings', { retirement: { birthYear: 1990 } })
    const { payCents, billsCents, everydayCents, yearlyCents, bigCents } = (
      await call('get_horizon')
    ).ahead!.usual!
    expect([yearlyCents, bigCents]).toEqual([MORE, MORE])
    const livingCents = billsCents + everydayCents + yearlyCents + bigCents
    const { plan } = await call('project_retirement')
    expect(plan.projection!.target!.nowMonthlyCents).toBe(livingCents)
    // Kept is less the card's interest, which the months ahead charge themselves.
    const { usual } = await call('get_monthly_totals')
    const interestCents = usual!.spentCents - livingCents
    expect(interestCents).toBeGreaterThanOrEqual(0)
    expect(usual!.keptCents).toBe(payCents - livingCents - interestCents)
    const wait = await call('when_can_i_afford', { amountCents: 5_000_000 })
    expect(wait.surplusPerPeriodCents).toBe(usual!.keptCents)
  })

  it('count what the budget sets aside for a goal once, and give the usual month in parts', async () => {
    const before = await free()
    const trip = { name: 'Trip', targetCents: 60_000, targetDate: '2027-05-15', setAside: true }
    await call('create_goal', trip)
    const { facts, usual } = (await call('get_horizon')).ahead!
    const { setAsideMonthlyCents } = facts.goals.find((goal) => goal.name === 'Trip')!
    expect(setAsideMonthlyCents).toBeGreaterThan(0)
    expect(Math.abs(before.plan - facts.monthlyCents - setAsideMonthlyCents)).toBeLessThan(
      CLOSE_CENTS,
    )
    expect(before.usual - usual!.monthlyCents).toBe(setAsideMonthlyCents)
    const { payCents, billsCents, everydayCents, sentAwayCents, yearlyCents, setAsideCents } =
      usual!
    expect({ billsCents, sentAwayCents, yearlyCents, setAsideCents }).toEqual({
      ...{ billsCents: 150_000, sentAwayCents: 0, yearlyCents: 0 },
      setAsideCents: setAsideMonthlyCents,
    })
    expect(payCents - billsCents - everydayCents - setAsideCents).toBe(usual!.monthlyCents)
  })

  describe('once money sent out of sight stops', () => {
    const LAST = '2026-11-08'
    const usual = async () => (await call('get_horizon')).ahead!.usual!
    const say = (transfersStoppedOn: string | null) =>
      call('update_settings', { transfersStoppedOn })
    const send = async (date: string, amountCents: number) =>
      fileUnder(
        await insertBankTransaction(ctx.db, checking, {
          ...{ date, name: 'Online Transfer', amountCents },
          ...{ primary: 'TRANSFER_OUT', detailed: 'TRANSFER_OUT_ACCOUNT_TRANSFER' },
        }),
        ids.moved,
      )

    it('leave it out on the owner’s word, and count it again when they take that back', async () => {
      const before = await free()
      await moveMonthly(MORE, { back: 0 })
      const going = await usual()
      expect(going.sentAwayLast).toEqual({ on: LAST, stopped: null })
      await say(LAST)
      expect(await free()).toEqual(before)
      expect(await usual()).toMatchObject({
        sentAwayCents: 0,
        sentAwayLast: { on: LAST, stopped: 'said' },
      })
      await say(null)
      expect(await usual()).toEqual(going)
    })

    it('count only what is sent after they said so', async () => {
      await moveMonthly(MORE, { back: 0 })
      await say(LAST)
      await send('2026-11-12', MORE)
      const { sentAwayCents, sentAwayLast } = await usual()
      expect(sentAwayCents).toBe(Math.round((MORE * DAYS_PER_MONTH) / USUAL_DAYS))
      expect(sentAwayLast).toEqual({ on: '2026-11-12', stopped: null })
    })

    it('leave it out by itself after far longer than usual, holidays or not', async () => {
      const before = await free()
      for (const day of ['04', '11', '18', '25']) await send(`2026-09-${day}`, MORE)
      expect(await usual()).toMatchObject({
        sentAwayCents: 0,
        sentAwayLast: { on: '2026-09-25', stopped: 'quiet' },
      })
      expect(await free()).toEqual(before)
    })

    it('go by the holidays to tell whether it goes on, though they are in no usual month', async () => {
      ctx.setNow(new Date('2026-11-27T18:00:00Z'))
      for (const date of ['2026-10-02', '2026-10-09', '2026-10-16']) await send(date, MORE)
      expect((await usual()).sentAwayLast).toMatchObject({ stopped: 'quiet' })
      await send('2026-11-26', MORE)
      const { sentAwayCents, sentAwayLast } = await usual()
      expect(sentAwayLast).toEqual({ on: '2026-11-26', stopped: null })
      expect(sentAwayCents).toBeGreaterThan(0)
    })

    it('count a bill it used to pay once that is paid from checking, and only once', async () => {
      const before = await free()
      await moveMonthly(MORE, { back: 0 })
      await say(LAST)
      await bill('Power', MORE, ids.insurance, checking)
      const tracked = await free()
      expect(before.usual - tracked.usual).toBe(MORE)
      const paid = { date: '2026-11-16', name: 'POWER', amountCents: MORE }
      await fileUnder(await insertBankTransaction(ctx.db, checking, paid), ids.insurance)
      expect(await free()).toEqual(tracked)
    })
  })

  it('say how much of the yearly costs is saved for, which is all the budgets hold of them', async () => {
    const { key, name, amountCents, cadence, dueDate } = await annualFee()
    const yearly = async () => {
      const { yearlyCents, yearlySavedCents } = (await call('get_horizon')).ahead!.usual!
      return { yearlyCents, yearlySavedCents }
    }
    expect(await yearly()).toEqual({ yearlyCents: MORE, yearlySavedCents: 0 })
    await call('add_sinking_fund', { name: 'Gym', amountCents, cadence, dueDate: '2027-06-01' })
    expect(await yearly()).toEqual({ yearlyCents: 2 * MORE, yearlySavedCents: MORE })
    await call('add_sinking_fund', { name, amountCents, cadence, dueDate, sourceKey: key })
    expect(await yearly()).toEqual({ yearlyCents: 2 * MORE, yearlySavedCents: 2 * MORE })
  })

  it.each([['the owner', false] as const, ['an assistant', true] as const])(
    'count a seasonal bill added by %s once, at its average, through a dear month',
    async (_, byAssistant) => {
      const power = { name: 'Power', matchPattern: 'power', categoryId: ids.fun }
      const input = billInputSchema.parse({
        ...{ ...power, amountCents: 2 * MORE, averageCents: MORE },
        ...{ cadence: 'month', anchorDate: '2026-12-01' },
      })
      const before = await free()
      await createBill(ctx.db, input, TODAY, { byAssistant })
      const tracked = await free()
      expect(before.usual - tracked.usual).toBe(MORE)
      for (const [i, month] of MONTHS.entries()) {
        const paid = { date: `${month}-01`, name: 'ACME POWER', amountCents: (i + 1) * 7_000 }
        await fileUnder(await insertBankTransaction(ctx.db, checking, paid), ids.fun)
      }
      expect(await free()).toEqual(tracked)
    },
  )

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
