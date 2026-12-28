// Following the paycheck split from stored data: payments and transfers in
// since payday, the plan kept when the pay period began, and the playbook
// reading progress against it. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NO_PAY } from '../src/domain/pay/current.js'
import { keepPaycheckPlan } from '../src/domain/playbook/keepPlan.js'
import { keepSplit, readKept, readKeptSplit } from '../src/domain/playbook/keptPlans.js'
import {
  paidDownBetween,
  paidIntoBetween,
  readWindow,
  savedBetween,
} from '../src/domain/playbook/progressFacts.js'
import { getSettings } from '../src/domain/settings.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'
import { CHOICE } from './fixtures/split.js'

// The test clock reads Tue, Nov 17, 2026. Pay comes every other Friday, the
// newest on Nov 13, so this pay period runs to Nov 26.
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

/** Money into an account, coded as the bank codes it. */
const moveIn = (accountId: string, date: string, cents: number, primary = 'TRANSFER_IN') =>
  insertBankTransaction(ctx.db, accountId, { date, name: 'MOVED IN', amountCents: -cents, primary })

/** Money out of an account: a charge, or a transfer out. */
const spend = (accountId: string, date: string, cents: number, primary: string | null = null) =>
  insertBankTransaction(ctx.db, accountId, { date, name: 'MOVED OUT', amountCents: cents, primary })

/** Payday on Nov 13 to the next on Nov 27. */
const PERIOD = { start: '2026-11-13', end: '2026-11-27' }

describe('paidDownBetween', () => {
  it('counts how far each card came down in a pay period: payments and refunds less charges', async () => {
    const { accountId: card } = await insertBankAccount(ctx.db, { type: 'credit' })
    const { accountId: charged } = await insertBankAccount(ctx.db, { type: 'credit' })
    await moveIn(card, '2026-11-14', 50_000)
    await moveIn(card, '2026-11-15', 2_000, 'GENERAL_MERCHANDISE') // a refund
    await moveIn(card, '2026-11-10', 9_000) // before payday
    await moveIn(card, '2026-11-27', 7_000) // the next payday, so the next period
    await spend(card, '2026-11-16', 12_000)
    await moveIn(charged, '2026-11-14', 5_000)
    await spend(charged, '2026-11-15', 8_000)
    const paid = await paidDownBetween(ctx.db, [card, charged], PERIOD)
    expect(Object.fromEntries(paid)).toEqual({ [card]: 40_000, [charged]: 0 })
  })
})

describe('paidIntoBetween', () => {
  it('counts what was paid into each card in a pay period, new charges left out', async () => {
    const { accountId: card } = await insertBankAccount(ctx.db, { type: 'credit' })
    const { accountId: charged } = await insertBankAccount(ctx.db, { type: 'credit' })
    await moveIn(card, '2026-11-14', 50_000)
    await moveIn(card, '2026-11-15', 2_000, 'GENERAL_MERCHANDISE') // a refund
    await moveIn(card, '2026-11-10', 9_000) // before payday
    await moveIn(card, '2026-11-27', 7_000) // the next payday, so the next period
    await spend(card, '2026-11-16', 12_000)
    await spend(charged, '2026-11-15', 8_000)
    const paid = await paidIntoBetween(ctx.db, [card, charged], PERIOD, TODAY)
    // A card with only new charges has nothing paid into it, so no entry.
    expect(Object.fromEntries(paid)).toEqual({ [card]: 52_000 })
  })
})

describe('savedBetween', () => {
  it('counts transfers in less transfers out, so a move between savings saves nothing', async () => {
    const { accountId: savings } = await insertBankAccount(ctx.db, { subtype: 'savings' })
    const { accountId: brokerage } = await insertBankAccount(ctx.db, { type: 'investment' })
    await moveIn(savings, '2026-11-14', 30_000)
    await moveIn(savings, '2026-11-15', 300, 'INCOME') // interest
    await spend(savings, '2026-11-16', 10_000, 'TRANSFER_OUT')
    await moveIn(brokerage, '2026-11-16', 10_000)
    await moveIn(savings, '2026-11-01', 99_000) // before payday
    await moveIn(savings, '2026-11-30', 99_000) // after the period
    expect(await savedBetween(ctx.db, [savings, brokerage], PERIOD)).toBe(30_000)
    expect(await savedBetween(ctx.db, [], PERIOD)).toBe(0)
    await spend(savings, '2026-11-17', 50_000, 'TRANSFER_OUT')
    expect(await savedBetween(ctx.db, [savings], PERIOD)).toBe(0)
  })
})

describe('readWindow', () => {
  it('reads a running period up to today, and a closed one up to its next payday', () => {
    expect(readWindow(PERIOD, TODAY)).toEqual({ start: '2026-11-13', end: '2026-11-18' })
    expect(readWindow(PERIOD, '2026-12-01')).toEqual(PERIOD)
  })
})

/** Checking paid $2,100 every two weeks, with spending since September; its id. */
async function paidChecking(): Promise<string> {
  const { accountId } = await insertBankAccount(ctx.db, {
    subtype: 'checking',
    balanceCents: 300_000,
  })
  await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
  for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
    await insertBankTransaction(ctx.db, accountId, {
      date,
      name: 'ACME STORE',
      amountCents: 50_000,
    })
  }
  return accountId
}

/** A card owing $1,500 at 24.99%, with $40 due on Nov 20; its id. */
async function owingCard(): Promise<string> {
  const { accountId } = await insertBankAccount(ctx.db, {
    name: 'Acme Card',
    type: 'credit',
    balanceCents: 150_000,
  })
  await ctx.db.query(
    `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents)
     VALUES ($1, 'credit', '2026-11-20', 4000)`,
    [accountId],
  )
  await call('update_account', { id: accountId, aprPercent: 24.99 })
  return accountId
}

const keep = async () => keepPaycheckPlan(ctx.db, await getSettings(ctx.db), TODAY, ctx.now())

describe('keepPaycheckPlan and the playbook', () => {
  it('keeps nothing while there is no paycheck to plan', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking' })
    expect(await keep()).toBe(false)
  })

  it('keeps nothing, and has no split, with pay given but no spending history', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking' })
    await call('set_pay', {
      pay: { amountCents: 210_000, cadence: 'biweek', nextPayday: '2026-11-27' },
    })
    const playbook = await call('get_payday_playbook')
    expect(playbook.lastPayday).not.toBeNull()
    expect(playbook.split).toBeNull()
    expect(await keep()).toBe(false)
  })

  describe('a split kept before what each card owed was recorded', () => {
    /** Keeps a split, then takes what the cards owed back out of it. */
    async function keepWithoutDebts() {
      await paidChecking()
      const card = await owingCard()
      await keep()
      await ctx.db.query("UPDATE paycheck_plans SET split = split - 'debts'")
      return card
    }
    const cards = async () => (await call('get_payday_playbook')).cards

    it('gets it added once, with its amounts left as they were', async () => {
      const card = await keepWithoutDebts()
      const before = await call('get_payday_playbook')
      expect(before.cards).toEqual([])
      expect(await keep()).toBe(true)
      const after = await call('get_payday_playbook')
      expect(after.split?.lines).toEqual(before.split?.lines)
      expect(after.cards.map((share) => share.accountId)).toEqual([card])
      expect(await keep()).toBe(false)
    })

    it('stays without it once a card was paid, as what it owed then is lost', async () => {
      const card = await keepWithoutDebts()
      await insertBankTransaction(ctx.db, card, {
        date: TODAY,
        name: 'PAYMENT THANK YOU',
        amountCents: -10_000,
        primary: 'LOAN_PAYMENTS',
      })
      expect(await keep()).toBe(false)
      expect(await cards()).toEqual([])
    })

    it('stays without it once a newer statement is in', async () => {
      const card = await keepWithoutDebts()
      await ctx.db.query(
        `INSERT INTO account_liabilities (account_id, kind, last_statement_date)
         VALUES ($1, 'credit', '2026-11-18')
         ON CONFLICT (account_id) DO UPDATE SET last_statement_date = '2026-11-18'`,
        [card],
      )
      expect(await keep()).toBe(false)
      expect(await cards()).toEqual([])
    })
  })

  describe('a statement that reaches here after the plan is kept', () => {
    const setStatement = (card: string, cents: number, date: string) =>
      ctx.db.query(
        `UPDATE account_liabilities
         SET last_statement_date = $3, last_statement_balance_cents = $2,
             next_payment_due_date = '2026-12-10', minimum_payment_cents = $4,
             interest_charged_cents = 0
         WHERE account_id = $1`,
        [card, cents, date, cents / 10],
      )
    /** A plan kept with a card owing more than there is, then a new statement on another; both ids. */
    async function billedLate(payFirst = 0) {
      await paidChecking()
      await call('update_settings', { savingsPlan: { cardPlan: 'statement' } })
      const planned = await owingCard()
      const late = await owingCard()
      await setStatement(planned, 900_000, '2026-10-20')
      await setStatement(late, 0, '2026-10-12')
      await ctx.db.query('UPDATE accounts SET balance_cents = 900000 WHERE id = $1', [planned])
      expect(await keep()).toBe(true)
      if (payFirst > 0) await moveIn(planned, TODAY, payFirst)
      // Dated before payday, but only now sent by the bank.
      await setStatement(late, 30_000, '2026-11-12')
      return { planned, late }
    }
    const shares = async () => (await call('get_payday_playbook')).cards

    it('has the plan made again, so a statement that can be cleared whole is', async () => {
      const { planned, late } = await billedLate()
      const replanned = await shares()
      expect(replanned[0]).toMatchObject({
        accountId: late,
        amountCents: 30_000,
        leftCents: 0,
        reason: 'Pays off the statement, so it costs no interest.',
      })
      expect(replanned[1]).toMatchObject({ accountId: planned })
      // The next look keeps it, and once kept it holds still.
      expect(await keep()).toBe(true)
      expect(await shares()).toEqual(replanned)
      expect(await keep()).toBe(false)
    })

    it('leaves a plan whose card money has begun to move, and says why the card gets nothing', async () => {
      const { planned, late } = await billedLate(10_000)
      expect(await keep()).toBe(false)
      const cards = await shares()
      expect(cards.map((share) => share.accountId)).toEqual([planned, late])
      expect(cards[1]).toMatchObject({
        amountCents: 0,
        owedCents: 30_000,
        onStatement: true,
        dueDate: '2026-12-10',
        reason: 'Nothing was due on it when this paycheck was planned. Your next plan counts it.',
      })
    })
  })

  it('holds the kept amounts still and checks off what was paid since payday', async () => {
    await paidChecking()
    const card = await owingCard()
    const { accountId: savings } = await insertBankAccount(ctx.db, { subtype: 'savings' })
    expect(await keep()).toBe(true)
    expect(await keep()).toBe(false)
    const debtLine = async () =>
      (await call('get_payday_playbook')).split!.lines.find((line) => line.kind === 'debt')!
    const planned = await debtLine()
    expect(planned).toMatchObject({ doneCents: 0, done: false })

    // Paying the card would shrink a plan worked out fresh; the kept one holds.
    await moveIn(card, TODAY, planned.amountCents)
    await ctx.db.query('UPDATE accounts SET balance_cents = balance_cents - $2 WHERE id = $1', [
      card,
      planned.amountCents,
    ])
    expect(await debtLine()).toMatchObject({
      amountCents: planned.amountCents,
      doneCents: planned.amountCents,
      done: true,
    })

    await moveIn(savings, TODAY, 1_000)
    const { split } = await call('get_payday_playbook')
    expect(split).toMatchObject({ periodStart: '2026-11-13', nextPayday: '2026-11-27' })
    const saving = split!.lines.filter((line) => line.kind !== 'debt' && line.kind !== 'bill')
    const spending = new Set(['essentials', 'fun'])
    expect(
      saving.reduce((sum, line) => sum + (spending.has(line.kind) ? 0 : line.doneCents), 0),
    ).toBe(1_000)
  })

  it('checks off a card paid exactly its step, though it was charged again since payday', async () => {
    await paidChecking()
    const card = await owingCard()
    expect(await keep()).toBe(true)
    const debtLine = async () =>
      (await call('get_payday_playbook')).split!.lines.find((line) => line.kind === 'debt')!
    const planned = await debtLine()
    // New charges are this paycheck's spending, not part of the card's step.
    await spend(card, TODAY, 7_200)
    await moveIn(card, TODAY, planned.amountCents)
    expect(await debtLine()).toMatchObject({
      amountCents: planned.amountCents,
      doneCents: planned.amountCents,
      done: true,
    })
  })

  it('gives one paycheck everywhere once it lands, though the split planned for another', async () => {
    await paidChecking()
    await owingCard()
    expect(await keep()).toBe(true)
    // Kept while the paycheck was a guess $2.88 more than the $2,100 that landed,
    // which went to essentials (no fun budgets here).
    const kept = (await readKept(ctx.db, '2026-11-13'))!
    const lines = kept.split.lines.map((line) =>
      line.kind === 'essentials' ? { ...line, amountCents: line.amountCents + 288 } : line,
    )
    const guessed = { ...kept.split, paycheckCents: 210_288, lines }
    await keepSplit(ctx.db, { periodStart: '2026-11-13', nextPayday: kept.nextPayday }, guessed)
    const { split } = await call('get_payday_playbook')
    expect(split!.paycheckCents).toBe(210_000)
    const total = split!.lines.reduce((sum, line) => sum + line.amountCents, 0)
    expect(total).toBe(split!.paycheckCents + split!.carriedCents)
    // Home's spending money left is the split's own essentials and fun less what was spent.
    const spending = split!.lines.filter(
      (line) => line.kind === 'essentials' || line.kind === 'fun',
    )
    const left = spending.reduce((sum, line) => sum + line.amountCents - line.doneCents, 0)
    expect((await call('get_cash_flow')).planSpendingLeftCents).toBe(left)
  })

  it('plans the pay period again when the card plan changes', async () => {
    await paidChecking()
    await owingCard()
    expect(await keep()).toBe(true)
    expect((await call('get_payday_playbook')).split?.cardPlan).toBe('split')
    await call('update_settings', { savingsPlan: { cardPlan: 'minimums' } })
    expect(
      await readKeptSplit(ctx.db, NO_PAY, '2026-11-13', { ...CHOICE, cardPlan: 'minimums' }),
    ).not.toBeNull()
    const { split } = await call('get_payday_playbook')
    expect(split?.cardPlan).toBe('minimums')
    expect(split!.lines.find((line) => line.kind === 'debt')?.amountCents).toBe(4_000)
  })

  it('plans the pay period again when a bill due in it is added, with what was paid before on its line', async () => {
    await paidChecking()
    const card = await owingCard()
    await moveIn(card, '2026-11-14', 4_000) // paid before the plan was made
    expect(await keep()).toBe(true)
    const before = (await call('get_payday_playbook')).split!
    expect(before.lines.some((line) => line.kind === 'bill')).toBe(false)

    await call('create_bill', {
      name: 'Car Loan',
      amountCents: 45_000,
      cadence: 'month',
      anchorDate: '2026-11-24',
    })
    // Before the plan is kept again, the playbook already plans with the bill.
    const fresh = (await call('get_payday_playbook')).split!
    expect(fresh.lines[0]).toMatchObject({ kind: 'bill', label: 'Car Loan', amountCents: 45_000 })
    expect(await keep()).toBe(true)
    expect(await keep()).toBe(false)

    const { split } = await call('get_payday_playbook')
    expect(split!.lines.find((line) => line.kind === 'bill')).toMatchObject({
      label: 'Car Loan',
      dueDate: '2026-11-24',
      done: false,
    })
    // Every dollar still has one job: the bill comes out of the rest.
    const total = (lines: { amountCents: number }[]) =>
      lines.reduce((sum, line) => sum + line.amountCents, 0)
    expect(total(split!.lines)).toBe(total(before.lines))
    // The card's line has the payment made before the plan, and counts it as done.
    const debt = split!.lines.find((line) => line.kind === 'debt')!
    expect(debt.doneCents).toBe(4_000)
    expect(debt.amountCents).toBeGreaterThan(4_000)
  })

  it('checks off a bill paid since payday, and leaves bills out of essentials', async () => {
    const checking = await paidChecking()
    await call('create_bill', {
      name: 'Power',
      amountCents: 6_000,
      cadence: 'month',
      anchorDate: '2026-11-15',
      matchPattern: 'CITY POWER',
    })
    await insertBankTransaction(ctx.db, checking, {
      date: '2026-11-15',
      name: 'CITY POWER',
      amountCents: 6_000,
    })
    expect(await keep()).toBe(true)
    const { split } = await call('get_payday_playbook')
    expect(split!.lines.find((line) => line.kind === 'bill')).toMatchObject({
      label: 'Power',
      doneCents: 6_000,
      done: true,
    })
    expect(split!.lines.find((line) => line.kind === 'essentials')?.doneCents).toBe(0)
  })

  it('counts essentials the way the budget does: pending charges in, bills categories out', async () => {
    const checking = await paidChecking()
    const groceries = await call('create_category', { name: 'Groceries', budgetCents: 40_000 })
    const car = await call('create_category', { name: 'Car' })
    const phone = await call('create_category', { name: 'Phone', budgetCents: 9_000 })
    await call('create_bill', {
      name: 'Car Loan',
      amountCents: 30_000,
      cadence: 'month',
      anchorDate: '2026-11-15',
      matchPattern: 'ACME AUTO',
      categoryId: car.id,
    })
    await call('create_bill', {
      name: 'Phone Plan',
      amountCents: 7_000,
      cadence: 'month',
      anchorDate: '2026-11-16',
      matchPattern: 'ACME MOBILE',
      categoryId: phone.id,
    })
    const charge = async (name: string, cents: number, categoryId: string, pending = false) => {
      const id = await insertBankTransaction(ctx.db, checking, {
        date: '2026-11-16',
        name,
        amountCents: cents,
        pending,
      })
      await call('update_transaction', { id, categoryId })
    }
    await charge('ACME AUTO', 30_000, car.id) // a bills category: never everyday spending
    await charge('ACME MOBILE', 7_000, phone.id) // a budgeted bill: its own line in the split
    await charge('ACME GROCER', 5_000, groceries.id, true) // pending, as the budget counts it
    expect(await keep()).toBe(true)

    const { split } = await call('get_payday_playbook')
    expect(split!.lines.find((line) => line.kind === 'essentials')?.doneCents).toBe(5_000)
    await call('update_settings', { includePending: false })
    const posted = (await call('get_payday_playbook')).split!
    expect(posted.lines.find((line) => line.kind === 'essentials')?.doneCents).toBe(0)
  })
})
