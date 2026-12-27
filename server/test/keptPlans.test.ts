// The split kept for each pay period (playbook/keptPlans.ts): kept in place
// of any before it, and read only while it still stands, by the same shape,
// plan choices and bills. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NO_PAY } from '../src/domain/pay/current.js'
import {
  asLanded,
  keepSplit,
  interestNow,
  landedIn,
  named,
  readKeptSplit,
  sameBills,
  stands,
} from '../src/domain/playbook/keptPlans.js'
import { balanceWindow } from '../src/domain/playbook/progressFacts.js'
import { SPLIT_VERSION, type PaycheckSplit, type SplitLine } from '../src/domain/playbook/split.js'
import type { PlanChoice } from '../src/domain/savings/planSettings.js'
import { CHOICE } from './fixtures/split.js'
import { createTestContext, insertBankAccount, resetData } from './helpers.js'

const BILL: SplitLine = {
  kind: 'bill',
  label: 'Power',
  amountCents: 6_000,
  reason: 'Due before payday.',
  accountId: null,
  goalId: null,
  dueDate: '2026-11-20',
  minimumCents: 0,
  interestSavedCents: 0,
  interestCents: 0,
}

const SPLIT: PaycheckSplit = {
  version: SPLIT_VERSION,
  ...CHOICE,
  paycheckCents: 100_000,
  carriedCents: 0,
  shortCents: 0,
  lines: [BILL],
  funCategoryIds: [],
}

const POWER = { name: 'Power', amountCents: 6_000, dueDate: '2026-11-20' }

describe('asLanded', () => {
  const line = (kind: 'essentials' | 'fun', amountCents: number): SplitLine => ({
    ...BILL,
    kind,
    label: kind,
    dueDate: null,
    amountCents,
  })
  // $1,000 planned with $500 carried: $60 power, $1,100 essentials, $340 fun.
  const planned = {
    ...SPLIT,
    carriedCents: 50_000,
    lines: [BILL, line('essentials', 110_000), line('fun', 34_000)],
  }
  const total = (split: PaycheckSplit) => split.lines.reduce((sum, one) => sum + one.amountCents, 0)

  it('reads the split for the paycheck that landed, the difference taken from fun money', () => {
    const landed = asLanded(planned, 99_712)
    expect(landed.paycheckCents).toBe(99_712)
    expect(landed.lines.map((one) => one.amountCents)).toEqual([6_000, 110_000, 33_712])
    expect(total(landed)).toBe(landed.paycheckCents + landed.carriedCents)
  })

  it('gives a bigger paycheck to fun money, and takes from essentials once fun runs out', () => {
    expect(asLanded(planned, 102_000).lines.map((one) => one.amountCents)).toEqual([
      6_000, 110_000, 36_000,
    ])
    const short = asLanded(planned, 50_000)
    expect(short.lines.map((one) => one.amountCents)).toEqual([6_000, 94_000, 0])
    expect(total(short)).toBe(short.paycheckCents + short.carriedCents)
  })

  it('is the split as kept until a paycheck lands, or when it lands as planned', () => {
    expect(asLanded(planned, 0)).toBe(planned)
    expect(asLanded(planned, 100_000)).toBe(planned)
  })
})

describe('landedIn', () => {
  const period = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }
  const paid = (date: string, amountCents: number) => ({
    ...NO_PAY,
    paychecks: [{ payerKey: 'acme', date, amountCents, depositIds: [] }],
  })

  it('is the pay that landed in the pay period, payday included', () => {
    expect(landedIn(paid('2026-11-13', 199_712), period)).toBe(199_712)
  })

  it('is 0 before a paycheck in the period has posted', () => {
    expect(landedIn(NO_PAY, period)).toBe(0)
    // The last period's paycheck, and the next one on payday itself, are not this one.
    expect(landedIn(paid('2026-10-30', 150_000), period)).toBe(0)
    expect(landedIn(paid('2026-11-27', 150_000), period)).toBe(0)
  })
})

describe('sameBills', () => {
  it('matches the bills a split planned with, in any order', () => {
    const water = { name: 'Water', amountCents: 3_000, dueDate: '2026-11-22' }
    const both = {
      ...SPLIT,
      lines: [BILL, { ...BILL, label: 'Water', amountCents: 3_000, dueDate: '2026-11-22' }],
    }
    expect(sameBills(SPLIT, [POWER])).toBe(true)
    expect(sameBills(both, [water, POWER])).toBe(true)
  })

  it('tells a bill added, dropped or changed since', () => {
    const car = { name: 'Car Loan', amountCents: 45_000, dueDate: '2026-11-24' }
    expect(sameBills(SPLIT, [POWER, car])).toBe(false)
    expect(sameBills(SPLIT, [])).toBe(false)
    expect(sameBills(SPLIT, [{ ...POWER, amountCents: 7_000 }])).toBe(false)
    expect(sameBills(SPLIT, [{ ...POWER, dueDate: '2026-11-21' }])).toBe(false)
  })
})

describe('stands', () => {
  it('reads a choice a split was kept before, as that choice’s default', () => {
    const { payoffOrder: _order, cushionSharePercent: _share, debtFreeBy: _by, ...older } = SPLIT
    const kept = older as PaycheckSplit
    expect(stands(kept, CHOICE)).toBe(true)
    expect(stands(kept, { ...CHOICE, payoffOrder: 'balance' })).toBe(false)
    // Kept before debt free dates: it stands until one is set.
    expect(stands(kept, { ...CHOICE, debtFreeBy: '2027-06-01' })).toBe(false)
  })

  it('takes any choice and any bills when given none', () => {
    expect(stands(SPLIT, null)).toBe(true)
    expect(stands(SPLIT, null, [])).toBe(false)
    expect(stands({ ...SPLIT, version: SPLIT_VERSION - 1 }, null)).toBe(false)
  })
})

describe('named', () => {
  const card = (accountId: string, label: string): SplitLine => ({
    ...BILL,
    kind: 'debt',
    label,
    accountId,
  })

  it("names each card or loan line as its account is now, leaving every other line's name", () => {
    const split = { ...SPLIT, lines: [BILL, card('c1', 'Old name'), card('gone', 'Closed card')] }
    expect(named(split, new Map([['c1', 'New name']])).lines.map((line) => line.label)).toEqual([
      'Power',
      'New name',
      'Closed card',
    ])
  })
})

describe('interestNow', () => {
  const card = (accountId: string): SplitLine => ({
    ...BILL,
    kind: 'debt',
    accountId,
    interestCents: 1_000,
  })
  const account = (id: string, aprPercent: number | null) => ({
    id,
    name: id,
    kind: 'credit_card' as const,
    balanceCents: 120_000,
    aprPercent,
    hidden: false,
    unsharedAt: null,
    bankDetails: null,
    paymentPlans: [],
  })

  it('keeps the planned interest of a card with no rate now, or one since removed', () => {
    const split = { ...SPLIT, lines: [card('no-rate'), card('gone'), card('rated')] }
    const lines = interestNow(split, [account('no-rate', null), account('rated', 12)]).lines
    expect(lines.map((line) => line.interestCents)).toEqual([1_000, 1_000, 1_200])
  })
})

describe('balanceWindow', () => {
  const window = { start: '2026-11-13', end: '2026-11-18' }

  it('counts paying down and saving from when a split was planned, if after payday', () => {
    expect(balanceWindow(window, '2026-11-16')).toEqual({ start: '2026-11-16', end: '2026-11-18' })
    expect(balanceWindow(window, '2026-11-13')).toEqual(window)
    expect(balanceWindow(window, undefined)).toEqual(window)
  })
})

describe('kept plans', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const period = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }
  /** The kept split as read by the default choices with these changed; null takes any. */
  const read = (choice: Partial<PlanChoice> | null, bills = null as (typeof POWER)[] | null) =>
    readKeptSplit(ctx.db, NO_PAY, period.periodStart, choice && { ...CHOICE, ...choice }, bills)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
  })

  it('keeps a split for a pay period in place of the one before', async () => {
    expect(await read({})).toBeNull()
    await keepSplit(ctx.db, period, SPLIT)
    expect(await read({})).toEqual(SPLIT)
    await keepSplit(ctx.db, period, { ...SPLIT, paycheckCents: 1 })
    expect(await read({})).toEqual({ ...SPLIT, paycheckCents: 1 })
  })

  it('reads none kept by another plan choice or in an older shape', async () => {
    await keepSplit(ctx.db, period, SPLIT)
    for (const change of [
      { cardPlan: 'minimums' as const },
      { payoffOrder: 'balance' as const },
      { starterCushionCents: 50_000 },
      { cushionSharePercent: 25 },
      { debtFreeBy: '2027-06-01' },
    ]) {
      expect(await read(change)).toBeNull()
    }
    expect(await read(null)).toEqual(SPLIT)
    const older = { ...SPLIT, version: SPLIT_VERSION - 1 }
    await ctx.db.query('UPDATE paycheck_plans SET split = $1', [JSON.stringify(older)])
    expect(await read(null)).toBeNull()
  })

  it('reads a card by the name the owner gave it since the split was kept', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { name: 'Bank Rewards', type: 'credit' })
    const debt: SplitLine = { ...BILL, kind: 'debt', label: 'Bank Rewards', accountId }
    await keepSplit(ctx.db, period, { ...SPLIT, lines: [BILL, debt] })
    await ctx.db.query(`UPDATE accounts SET display_name = 'Travel card' WHERE id = $1`, [
      accountId,
    ])
    const lines = (await read({}))!.lines
    expect(lines.map((line) => line.label)).toEqual(['Power', 'Travel card'])
  })

  it("reads a card's interest at its balance now, the figure every screen gives", async () => {
    const card = async (name: string) =>
      (await insertBankAccount(ctx.db, { name, type: 'credit', balanceCents: 240_000 })).accountId
    const [carried, paid] = [await card('Acme Card'), await card('Paid Card')]
    await ctx.db.query('UPDATE accounts SET apr_bps = 2400', [])
    // Kept at payday on smaller balances; the paid card was planned to cost nothing.
    const line = (accountId: string, interestCents: number): SplitLine => ({
      ...BILL,
      kind: 'debt',
      accountId,
      interestCents,
    })
    await keepSplit(ctx.db, period, {
      ...SPLIT,
      lines: [BILL, line(carried, 3_000), line(paid, 0)],
    })
    const lines = (await read({}))!.lines
    // $2,400 at 24% costs $48 a month now.
    expect(lines.map((one) => one.interestCents)).toEqual([0, 4_800, 0])
  })

  it('reads none planned before a bill due in the pay period changed', async () => {
    await keepSplit(ctx.db, period, SPLIT)
    expect(await read({}, [POWER])).toEqual(SPLIT)
    expect(await read({}, [{ ...POWER, amountCents: 7_000 }])).toBeNull()
  })
})
