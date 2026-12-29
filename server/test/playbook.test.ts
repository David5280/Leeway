// The payday playbook through its action: the last pay period closed out
// from real spending, the leftover's suggestions, the new paycheck's plan on
// the same figures as safe to spend, and nothing to close out while no pay
// is known. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { keepPaycheckPlan } from '../src/domain/playbook/keepPlan.js'
import { keepSplit } from '../src/domain/playbook/keptPlans.js'
import { SPLIT_VERSION } from '../src/domain/playbook/split.js'
import { line } from '../src/domain/playbook/splitLine.js'
import { getSettings, periodConfig } from '../src/domain/settings.js'
import { cadenceOf, convertBudget, convertCadence } from '../src/lib/periods.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { CHOICE } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'
import { withoutUuids } from './uuids.js'

// The test clock reads Tue, Nov 17, 2026. Pay comes every other Friday, the
// newest on Nov 13, so the period that just closed ran Oct 30 to Nov 12.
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

/** $400 a month of groceries is this much a paycheck, to the whole dollar. */
const GROCERIES_A_PAYCHECK = convertBudget(40_000, 'month', 'biweek')

/** A checking account holding $3,000, paid $2,100 every two weeks; its id. */
async function paidChecking(): Promise<string> {
  const { accountId } = await insertBankAccount(ctx.db, {
    subtype: 'checking',
    mask: '9876',
    balanceCents: 300_000,
  })
  await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
  return accountId
}

/** Files a new purchase or transfer on the day given into a category. */
async function spend(accountId: string, categoryId: string, date: string, cents: number) {
  const id = await insertBankTransaction(ctx.db, accountId, {
    date,
    name: 'ACME STORE',
    amountCents: cents,
  })
  await ctx.db.query('UPDATE transactions SET category_id = $2 WHERE id = $1', [id, categoryId])
}

const groceries = () => call('create_category', { name: 'Groceries', budgetCents: 40_000 })

describe('get_payday_playbook', () => {
  it('closes out the last pay period from what was spent in it', async () => {
    const accountId = await paidChecking()
    const { id } = await groceries()
    await spend(accountId, id, '2026-10-29', 3_000) // the period before
    await spend(accountId, id, '2026-11-05', 12_000) // in the period
    await spend(accountId, id, '2026-11-14', 5_000) // the new period
    const playbook = await call('get_payday_playbook')
    expect(playbook).toMatchObject({
      lastPayday: '2026-11-13',
      justPaid: false,
      nextPayday: '2026-11-27',
      paydaySource: 'detected_income',
    })
    expect(playbook.closeOut).toMatchObject({
      by: 'budget',
      start: '2026-10-30',
      end: '2026-11-12',
      budgetedCents: GROCERIES_A_PAYCHECK,
      spentCents: 12_000,
      leftoverCents: GROCERIES_A_PAYCHECK - 12_000,
    })
  })

  it('closes a paycheck out against its own plan, ending where the spending limit left off', async () => {
    const accountId = await paidChecking()
    const { id } = await groceries()
    const treats = await call('create_category', { name: 'Treats' })
    await keepSplit(
      ctx.db,
      { periodStart: '2026-10-30', nextPayday: '2026-11-13' },
      {
        version: SPLIT_VERSION,
        ...CHOICE,
        paycheckCents: 210_000,
        carriedCents: 0,
        shortCents: 0,
        funCategoryIds: [],
        lines: [
          line({ kind: 'savings', label: 'Savings', amountCents: 170_000, reason: '' }),
          line({ kind: 'essentials', label: 'Essentials', amountCents: 30_000, reason: '' }),
          line({ kind: 'fun', label: 'Fun money', amountCents: 10_000, reason: '' }),
        ],
      },
    )
    await spend(accountId, id, '2026-11-05', 12_000)
    // No budget of its own, so the budgets alone would never have counted it.
    await spend(accountId, treats.id, '2026-11-12', 33_000)
    ctx.setNow(new Date('2026-11-12T18:00:00Z'))
    const lastDay = await call('get_spending_limit')
    ctx.setNow(new Date('2026-11-13T18:00:00Z'))
    const { closeOut } = await call('get_payday_playbook')
    expect(closeOut).toEqual({
      by: 'plan',
      start: '2026-10-30',
      end: '2026-11-12',
      days: 14,
      budgetedCents: 40_000,
      spentCents: 45_000,
      leftoverCents: -5_000,
      categories: [
        {
          categoryId: treats.id,
          name: 'Treats',
          budgetCents: null,
          spentCents: 33_000,
          leftCents: null,
        },
        {
          categoryId: id,
          name: 'Groceries',
          budgetCents: null,
          spentCents: 12_000,
          leftCents: null,
        },
      ],
    })
    expect(lastDay).toMatchObject({ by: 'plan', limitCents: 40_000, leftCents: -5_000 })
  })

  it('leaves a quarterly charge out of the leftover, since its budget saved for it', async () => {
    const accountId = await paidChecking()
    await groceries()
    const health = await call('create_category', { name: 'Health', budgetCents: 10_000 })
    for (const date of ['2026-02-05', '2026-05-05', '2026-08-05', '2026-11-05']) {
      await spend(accountId, health.id, date, 26_400)
    }
    const playbook = await call('get_payday_playbook')
    expect(playbook.closeOut?.categories.map((row) => row.name)).toEqual(['Groceries'])
    expect(playbook.closeOut?.leftoverCents).toBe(GROCERIES_A_PAYCHECK)
  })

  it('greets a paycheck that just landed', async () => {
    await paidChecking()
    ctx.setNow(new Date('2026-11-14T18:00:00Z'))
    const playbook = await call('get_payday_playbook')
    expect(playbook).toMatchObject({ lastPayday: '2026-11-13', justPaid: true })
  })

  it('never counts a transfer between own accounts as spending', async () => {
    const accountId = await paidChecking()
    await groceries()
    const transfer = await call('create_category', { name: 'Own transfers', kind: 'transfer' })
    await spend(accountId, transfer.id, '2026-11-06', 50_000)
    const playbook = await call('get_payday_playbook')
    expect(playbook.closeOut?.spentCents).toBe(0)
  })

  const springTrip = () =>
    call('create_goal', { name: 'Spring trip', targetCents: 100_000, targetDate: '2027-04-01' })

  it('leaves the leftover to the split, which plans it with the paycheck', async () => {
    await paidChecking()
    await groceries()
    await springTrip()
    const playbook = await call('get_payday_playbook')
    expect(playbook.closeOut?.leftoverCents).toBeGreaterThan(0)
    expect(playbook.split?.carriedCents).toBe(90_000)
    expect(playbook.suggestions).toEqual([])
  })

  it('suggests where the leftover could go when no usual paycheck can be split', async () => {
    // A pay schedule the owner set, with no paycheck seen yet: nothing to split.
    await call('update_settings', {
      period: { kind: 'paycheck', frequency: 'biweekly', anchorDate: '2026-11-13' },
    })
    await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 300_000 })
    await groceries()
    await springTrip()
    const playbook = await call('get_payday_playbook')
    expect(playbook.split).toBeNull()
    expect(playbook.suggestions).toContainEqual(
      expect.objectContaining({ kind: 'goal', label: 'Spring trip' }),
    )
    const total = playbook.suggestions.reduce((sum, one) => sum + one.amountCents, 0)
    expect(total).toBeLessThanOrEqual(GROCERIES_A_PAYCHECK)
  })

  it('suggests nothing after an overspent period', async () => {
    const accountId = await paidChecking()
    const { id } = await groceries()
    await spend(accountId, id, '2026-11-05', 25_000)
    await springTrip()
    const playbook = await call('get_payday_playbook')
    expect(playbook.closeOut?.leftoverCents).toBe(GROCERIES_A_PAYCHECK - 25_000)
    expect(playbook.suggestions).toEqual([])
  })

  it('quotes what can be spent now as get_cash_flow leads with it, set-asides held back', async () => {
    await paidChecking()
    await groceries()
    await call('add_sinking_fund', {
      name: 'Car insurance',
      amountCents: 60_000,
      cadence: 'year',
      dueDate: '2027-06-01',
    })
    const { plan } = await call('get_payday_playbook')
    const { safeCents, spendable } = await call('get_cash_flow')
    // The budget's room after the set-aside is less than the $3,000 in checking.
    expect(plan.safeToSpendCents).toBe(spendable!.leadCents)
    expect(plan.safePerDayCents).toBe(spendable!.perDayCents)
    expect(plan.safeToSpendCents).toBe(spendable!.leadCents)
    expect(plan.safeToSpendCents).toBeLessThan(safeCents)
  })

  it('plans the new paycheck on the same figures as safe to spend', async () => {
    await paidChecking()
    await call('create_bill', {
      name: 'Rent',
      amountCents: 150_000,
      cadence: 'month',
      anchorDate: '2026-11-25',
    })
    await call('add_sinking_fund', {
      name: 'Car insurance',
      amountCents: 60_000,
      cadence: 'year',
      dueDate: '2027-06-01',
    })
    const { plan } = await call('get_payday_playbook')
    const flow = await call('get_cash_flow')
    const { funds } = await call('list_sinking_funds')
    const period = cadenceOf(periodConfig(await getSettings(ctx.db)))
    expect(plan.paycheckCents).toBe(210_000)
    expect(plan.safeToSpendCents).toBe(flow.spendable!.leadCents)
    expect(plan.lines).toEqual([
      {
        kind: 'bill',
        name: 'Rent',
        amountCents: 150_000,
        dueDate: '2026-11-25',
        paid: false,
        overdue: false,
      },
      {
        kind: 'sinking_fund',
        name: 'Car insurance',
        amountCents: convertCadence(funds[0]!.perPeriodCents, period, 'biweek'),
        dueDate: null,
        paid: false,
        overdue: false,
      },
    ])
    expect(plan.everydayCents).toBe(210_000 - plan.billsCents - plan.setAsideCents)
  })

  it('counts a bill already paid this pay period, so the figure holds still once rent clears', async () => {
    const accountId = await paidChecking()
    await call('create_bill', {
      name: 'Rent',
      amountCents: 150_000,
      cadence: 'month',
      anchorDate: '2026-10-25',
      matchPattern: 'LANDLORD',
    })
    const before = (await call('get_payday_playbook')).plan
    // Nov 26: rent cleared the day after it was due.
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-26',
      name: 'LANDLORD RENT',
      amountCents: 150_000,
    })
    ctx.setNow(new Date('2026-11-26T18:00:00Z'))
    const after = (await call('get_payday_playbook')).plan
    const flow = await call('get_cash_flow')
    expect(after.lines[0]).toMatchObject({ name: 'Rent', dueDate: '2026-11-25', paid: true })
    expect(after.everydayCents).toBe(before.everydayCents)
    expect(after.everydayCents).toBe(210_000 - 150_000 - after.setAsideCents)
    // The cash line no longer waits on it.
    expect(flow.billsDue.map((bill) => bill.name)).not.toContain('Rent')
  })

  it('shows where the next paycheck will go the day before it lands', async () => {
    await paidChecking()
    await groceries()
    ctx.setNow(new Date('2026-11-26T18:00:00Z'))
    const { ahead } = await call('get_payday_playbook')
    expect(ahead).toMatchObject({ payday: '2026-11-27', paycheckCents: 210_000 })
    expect(ahead?.jobs.length).toBeGreaterThan(0)
  })

  it('works the next paycheck out just as payday itself will', async () => {
    await paidChecking()
    await groceries()
    ctx.setNow(new Date('2026-11-26T18:00:00Z'))
    const { ahead } = await call('get_payday_playbook')
    ctx.setNow(new Date('2026-11-27T18:00:00Z'))
    const onPayday = await call('get_payday_playbook')
    expect(ahead?.jobs).toEqual(onPayday.jobs)
  })

  it('counts what is still unpaid the day before payday once, as payday itself will', async () => {
    await paidChecking()
    await groceries()
    const owed = { amountCents: 40_000, cadence: 'month' as const }
    // Due before payday, and on it.
    for (const [name, anchorDate] of [
      ['Water', '2026-11-25'],
      ['Rent', '2026-11-27'],
    ] as const) {
      await call('create_bill', { name, anchorDate, matchPattern: name, ...owed })
    }
    const card = await insertBankAccount(ctx.db, {
      name: 'Acme Card',
      type: 'credit',
      balanceCents: 50_000,
    })
    await call('update_account', { id: card.accountId, aprPercent: 24.99 })
    // The plan kept for this pay period still sends money to the card.
    await keepPaycheckPlan(ctx.db, await getSettings(ctx.db), '2026-11-17', ctx.now())
    ctx.setNow(new Date('2026-11-26T18:00:00Z'))
    const { ahead } = await call('get_payday_playbook')
    ctx.setNow(new Date('2026-11-27T18:00:00Z'))
    const onPayday = await call('get_payday_playbook')
    expect(ahead?.jobs).toEqual(onPayday.jobs)
    // Every dollar once: the $3,000 in checking and the $2,100 paycheck.
    expect(ahead).toMatchObject({ carriedCents: 300_000, paycheckCents: 210_000 })
    expect(ahead?.jobs.reduce((sum, job) => sum + job.cents, 0)).toBe(510_000)
    expect(ahead?.jobs.find((job) => job.kind === 'bills')?.cents).toBe(80_000)
    // Each card's share, which the debt job adds up, and when its pay period ends.
    const toCards = ahead?.jobs.find((job) => job.kind === 'debt')?.cents
    expect(ahead?.debts).toEqual([{ accountId: card.accountId, amountCents: toCards }])
    expect(ahead?.nextPayday).toBe(onPayday.nextPayday)
  })

  it('looks ahead only in the last days before payday', async () => {
    await paidChecking()
    await groceries()
    const playbook = await call('get_payday_playbook')
    expect(playbook.ahead).toBeNull()
  })

  it('looks ahead at nothing while the payday is only a guess', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertPaychecks(ctx.db, accountId, ['2026-11-13'], 210_000)
    await groceries()
    ctx.setNow(new Date('2026-12-14T18:00:00Z'))
    const playbook = await call('get_payday_playbook')
    expect(playbook).toMatchObject({ paydayEstimate: true, nextPayday: '2026-12-15', ahead: null })
  })

  it('looks ahead at nothing while no paycheck is known', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking' })
    await groceries()
    ctx.setNow(new Date('2026-11-26T18:00:00Z'))
    const playbook = await call('get_payday_playbook')
    expect(playbook.ahead).toBeNull()
  })

  it('shows no account number anywhere', async () => {
    await paidChecking()
    await groceries()
    const playbook = await call('get_payday_playbook')
    expect(withoutUuids(JSON.stringify(playbook))).not.toContain('9876')
  })

  it('has nothing to close out while no pay is known', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking' })
    await groceries()
    const playbook = await call('get_payday_playbook')
    expect(playbook).toMatchObject({
      lastPayday: null,
      justPaid: false,
      closeOut: null,
      suggestions: [],
      paydaySource: 'period_end',
    })
    expect(playbook.plan.paycheckCents).toBeNull()
    expect(playbook.plan.everydayCents).toBeNull()
  })
})
