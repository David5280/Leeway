// Safe to spend holds back what the money plan still sends from checking this
// pay period (playbook/planHold.ts): cards beyond the minimums already taken
// out as bills, the emergency fund, goals and savings. Every name and amount
// is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { BillDue } from '../src/domain/billsAhead.js'
import { getCashFlow, safeToSpend } from '../src/domain/cashFlow.js'
import { keepSplit } from '../src/domain/playbook/keptPlans.js'
import { NO_PAY } from '../src/domain/pay/current.js'
import { planHolds, readPlanState, spendingLeft } from '../src/domain/playbook/planHold.js'
import type { TrackedLine } from '../src/domain/playbook/progress.js'
import { SPLIT_VERSION, type PaycheckSplit, type SplitLine } from '../src/domain/playbook/split.js'
import { line } from '../src/domain/playbook/splitLine.js'
import { getSettings } from '../src/domain/settings.js'
import { CHOICE } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

// The test clock reads Tue, Nov 17, 2026.
const TODAY = '2026-11-17'

const tracked = (fields: Parameters<typeof line>[0], doneCents = 0): TrackedLine => ({
  ...line(fields),
  doneCents,
  done: doneCents >= fields.amountCents,
})

/** A card's minimum still owed, due before payday. */
const minimumDue = (accountId: string, amountCents: number): BillDue => ({
  billId: null,
  accountId,
  name: 'Acme Card payment',
  dueDate: '2026-11-20',
  amountCents,
  overdue: false,
})

describe('planHolds', () => {
  it('holds what waits in checking for a later paycheck, so it is never safe to spend', () => {
    const kept = tracked({ kind: 'next_bills', label: 'Kept', amountCents: 9_000, reason: '' })
    expect(planHolds([kept], [])).toEqual([
      { kind: 'next_bills', label: 'Kept', accountId: null, amountCents: 9_000 },
    ])
  })

  const lines = [
    tracked({ kind: 'bill', label: 'Rent', amountCents: 150_000, reason: '' }),
    tracked({
      kind: 'debt',
      label: 'Acme Card',
      amountCents: 59_100,
      reason: '',
      accountId: 'acme',
      minimumCents: 5_000,
    }),
    tracked({ kind: 'essentials', label: 'Essentials', amountCents: 40_000, reason: '' }),
    tracked({ kind: 'fun', label: 'Fun money', amountCents: 20_000, reason: '' }),
    tracked({ kind: 'set_aside', label: 'Car insurance', amountCents: 9_000, reason: '' }),
    tracked(
      { kind: 'emergency_fund', label: 'Emergency fund', amountCents: 59_100, reason: '' },
      20_000,
    ),
    tracked({ kind: 'goal', label: 'Trip', amountCents: 10_000, reason: '' }, 10_000),
  ]

  it('holds what cards and savings still need, less what went toward them', () => {
    expect(planHolds(lines, [])).toEqual([
      { kind: 'debt', label: 'Acme Card', accountId: 'acme', amountCents: 59_100 },
      { kind: 'emergency_fund', label: 'Emergency fund', accountId: null, amountCents: 39_100 },
    ])
  })

  it('leaves out the minimum the bills before payday already take out', () => {
    const [card] = planHolds(lines, [minimumDue('acme', 5_000), minimumDue('other', 9_000)])
    expect(card).toEqual({
      kind: 'debt',
      label: 'Acme Card',
      accountId: 'acme',
      amountCents: 54_100,
    })
  })

  it('holds what is left past the payments made and the minimum the bills hold', () => {
    const acme = (doneCents: number) => [{ ...lines[1]!, doneCents }]
    const held = (doneCents: number, bills: BillDue[]) =>
      planHolds(acme(doneCents), bills)[0]?.amountCents ?? 0
    // Part of the minimum paid, still owed in the bills: the rest is held there.
    expect(held(2_000, [minimumDue('acme', 3_000)])).toBe(54_100)
    // Paid before the statement that asks for it: the bills hold that much of what is left.
    expect(held(20_000, [minimumDue('acme', 5_000)])).toBe(34_100)
    // Once the minimum is paid it leaves the bills, and the payment counts here.
    expect(held(20_000, [])).toBe(39_100)
    // New charges outrun payments: never more than the line beyond its minimum.
    expect(held(-8_000, [minimumDue('acme', 5_000)])).toBe(54_100)
    expect(held(59_100, [])).toBe(0)
  })
})

describe('spendingLeft', () => {
  const lines = [
    tracked({ kind: 'bill', label: 'Rent', amountCents: 150_000, reason: '' }),
    tracked({ kind: 'essentials', label: 'Essentials', amountCents: 40_000, reason: '' }, 12_000),
    tracked({ kind: 'fun', label: 'Fun money', amountCents: 20_000, reason: '' }, 5_000),
    tracked({ kind: 'goal', label: 'Trip', amountCents: 10_000, reason: '' }),
  ]

  it('is the essentials and fun money less what was spent', () => {
    expect(spendingLeft(lines)).toBe(43_000)
  })

  it('goes below zero once spending runs past it', () => {
    const over = [{ ...lines[1]!, doneCents: 70_000 }]
    expect(spendingLeft(over)).toBe(-30_000)
  })
})

describe('safeToSpend with the plan held back', () => {
  const checking = [{ availableCents: 100_000, balanceCents: 100_000 }]
  const payday = {
    date: '2026-11-27',
    source: 'detected_income' as const,
    amountCents: 200_000,
    cadence: 'biweek' as const,
    estimate: false,
  }
  const hold = (amountCents: number) => [
    { kind: 'debt' as const, label: 'Acme Card', accountId: 'acme', amountCents },
  ]
  const plan = (amountCents: number) => ({ holds: hold(amountCents), spendingLeftCents: null })

  it('takes the hold out of safe to spend, and lists it', () => {
    const flow = safeToSpend(checking, [], payday, TODAY, plan(30_000))
    expect(flow).toMatchObject({ planHeldCents: 30_000, safeCents: 70_000, shortfallCents: 0 })
    expect(flow.planHeld).toEqual(hold(30_000))
  })

  it('never calls a hold larger than the cash a shortfall: the plan can change', () => {
    const flow = safeToSpend(checking, [], payday, TODAY, plan(130_000))
    expect(flow).toMatchObject({ safeCents: 0, shortfallCents: 0, perDayCents: 0 })
  })

  it('holds nothing when no plan is given', () => {
    expect(safeToSpend(checking, [], payday, TODAY)).toMatchObject({
      planHeld: [],
      planHeldCents: 0,
      safeCents: 100_000,
    })
  })
})

describe('readPlanState', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>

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

  const split = (lines: SplitLine[], fields: Partial<PaycheckSplit> = {}): PaycheckSplit => ({
    version: SPLIT_VERSION,
    ...CHOICE,
    paycheckCents: 200_000,
    carriedCents: 0,
    lines,
    shortCents: 0,
    funCategoryIds: [],
    ...fields,
  })

  /** The pay period running today: payday Nov 13 to the next on Nov 27. */
  const RUNNING = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }

  async function keepCardPlan(fields: Partial<PaycheckSplit> = {}, period = RUNNING) {
    const { accountId } = await insertBankAccount(ctx.db, { type: 'credit', name: 'Acme Card' })
    const card = line({
      kind: 'debt',
      label: 'Acme Card',
      amountCents: 40_000,
      reason: '',
      accountId,
    })
    await keepSplit(ctx.db, period, split([card], fields))
    return accountId
  }

  it('holds what the kept split still sends to a card, after payments since payday', async () => {
    const card = await keepCardPlan()
    await insertBankTransaction(ctx.db, card, {
      date: '2026-11-14',
      name: 'PAYMENT THANK YOU',
      amountCents: -15_000,
      primary: 'LOAN_PAYMENTS',
    })
    const settings = await getSettings(ctx.db)
    // Named as every screen names the card: its bank in front (accountName.ts).
    expect((await readPlanState(ctx.db, settings, TODAY, [], NO_PAY)).holds).toEqual([
      { kind: 'debt', label: 'Test Acme Card', accountId: card, amountCents: 25_000 },
    ])
  })

  it('names the hold as the card is named now, though it was renamed since the split was kept', async () => {
    const card = await keepCardPlan()
    await ctx.db.query(`UPDATE accounts SET display_name = 'Travel card' WHERE id = $1`, [card])
    const settings = await getSettings(ctx.db)
    expect((await readPlanState(ctx.db, settings, TODAY, [], NO_PAY)).holds).toEqual([
      { kind: 'debt', label: 'Travel card', accountId: card, amountCents: 40_000 },
    ])
  })

  it('holds nothing before a split is kept, or one kept by other plan choices', async () => {
    const settings = await getSettings(ctx.db)
    expect((await readPlanState(ctx.db, settings, TODAY, [], NO_PAY)).holds).toEqual([])
    await keepCardPlan({ cardPlan: 'minimums' })
    expect((await readPlanState(ctx.db, settings, TODAY, [], NO_PAY)).holds).toEqual([])
  })

  it('holds nothing for a pay period that has closed', async () => {
    await keepCardPlan({}, { periodStart: '2026-10-30', nextPayday: '2026-11-13' })
    expect(
      (await readPlanState(ctx.db, await getSettings(ctx.db), TODAY, [], NO_PAY)).holds,
    ).toEqual([])
  })

  it("leaves the split's spending money, less what was spent since payday", async () => {
    const { accountId } = await insertBankAccount(ctx.db, { type: 'credit', name: 'Acme Card' })
    const spending = [
      line({ kind: 'essentials', label: 'Essentials', amountCents: 40_000, reason: '' }),
      line({ kind: 'fun', label: 'Fun money', amountCents: 20_000, reason: '' }),
    ]
    await keepSplit(ctx.db, RUNNING, split(spending))
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-15',
      name: 'GROCER',
      amountCents: 7_500,
      primary: 'FOOD_AND_DRINK',
    })
    const settings = await getSettings(ctx.db)
    const state = await readPlanState(ctx.db, settings, TODAY, [], NO_PAY)
    expect(state).toEqual({ holds: [], spendingLeftCents: 52_500 })
  })

  it('leaves spending money for the paycheck that landed, not the one the split planned', async () => {
    const spending = [
      line({ kind: 'essentials', label: 'Essentials', amountCents: 40_000, reason: '' }),
      line({ kind: 'fun', label: 'Fun money', amountCents: 20_000, reason: '' }),
    ]
    await keepSplit(ctx.db, RUNNING, split(spending))
    // $2,000 planned, $1,997.12 landed: $2.88 less to spend, as the split now reads.
    const pay = {
      ...NO_PAY,
      paychecks: [{ payerKey: 'acme', date: '2026-11-13', amountCents: 199_712, depositIds: [] }],
    }
    const settings = await getSettings(ctx.db)
    const state = await readPlanState(ctx.db, settings, TODAY, [], pay)
    expect(state.spendingLeftCents).toBe(59_712)
  })

  it('knows no spending money before a split is kept', async () => {
    const state = await readPlanState(ctx.db, await getSettings(ctx.db), TODAY, [], NO_PAY)
    expect(state.spendingLeftCents).toBeNull()
  })

  it('counts a paycheck still pending as cash, but not one the bank never settled', async () => {
    const { accountId } = await insertBankAccount(ctx.db, {
      subtype: 'checking',
      balanceCents: 100_000,
    })
    const deposit = (date: string, amountCents: number) =>
      insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'ACME PAYROLL',
        amountCents,
        pending: true,
        primary: 'INCOME',
      })
    await deposit('2026-11-16', -200_000)
    // Over a week old: a deposit the bank never settled is not on its way.
    await deposit('2026-11-09', -50_000)
    const flow = await getCashFlow(ctx.db, await getSettings(ctx.db), TODAY)
    expect(flow).toMatchObject({ cashCents: 300_000, planSpendingLeftCents: null })
  })

  it('lowers safe to spend by the hold', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 100_000 })
    await keepCardPlan()
    const flow = await getCashFlow(ctx.db, await getSettings(ctx.db), TODAY)
    expect(flow).toMatchObject({ cashCents: 100_000, planHeldCents: 40_000, safeCents: 60_000 })
  })
})
