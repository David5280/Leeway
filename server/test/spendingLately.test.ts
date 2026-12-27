// Everyday spending lately, through get_spending_lately: the stretch running
// now is the spending limit, and each one before it is held to its own plan.
// Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { keepSplit } from '../src/domain/playbook/keptPlans.js'
import { SPLIT_VERSION, type SplitLine } from '../src/domain/playbook/split.js'
import { line } from '../src/domain/playbook/splitLine.js'
import type { SpendingLately } from '../src/domain/spendingDays.js'
import { addDays } from '../src/lib/dates.js'
import { actionCaller } from './actionCaller.js'
import { CHOICE } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

let ctx: Awaited<ReturnType<typeof createTestContext>>
const { call } = actionCaller(() => ctx)

// The test clock reads Tue, Nov 17, 2026, five days into the pay period.
const RUNNING = '2026-11-13'
let checking: string

const essentials = (amountCents: number) =>
  line({ kind: 'essentials', label: 'Essentials', amountCents, reason: '' })

const keepPlan = (periodStart: string, lines: SplitLine[]) =>
  keepSplit(
    ctx.db,
    { periodStart, nextPayday: addDays(periodStart, 14) },
    {
      version: SPLIT_VERSION,
      ...CHOICE,
      paycheckCents: 200_000,
      carriedCents: 0,
      lines,
      shortCents: 0,
      funCategoryIds: [],
    },
  )

const spend = (date: string, amountCents: number, name = 'GROCER') =>
  insertBankTransaction(ctx.db, checking, { date, name, amountCents })

/** A category holding every charge so far with this word in its name. */
async function categoryFor(name: string, pattern: string): Promise<string> {
  const { id } = await call('create_category', { name })
  await call('create_rule', { pattern, field: 'description', categoryId: id })
  return id
}

const lately = (): Promise<SpendingLately> => call('get_spending_lately')
const running = ({ stretches }: SpendingLately) => stretches.at(-1)!

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  checking = (await insertBankAccount(ctx.db, { subtype: 'checking', name: 'Checking' })).accountId
})

describe('get_spending_lately, by the paycheck plan', () => {
  /** Paid every two weeks, as the owner entered it. */
  const paidBiweekly = () =>
    call('set_pay', {
      pay: {
        amountCents: 200_000,
        cadence: 'biweek',
        nextPayday: '2026-11-27',
      },
    })

  it('gives the running stretch the very figures of the spending limit', async () => {
    await paidBiweekly()
    await keepPlan(RUNNING, [essentials(60_000)])
    await spend('2026-11-13', 1_000)
    await spend('2026-11-17', 7_000)
    const found = await lately()
    const limit = (await call('get_spending_limit'))!
    expect(found).toMatchObject({ today: '2026-11-17', by: 'plan' })
    const { start, end, limitCents, spentCents, projectedCents } = limit
    expect(running(found)).toMatchObject({ start, end, limitCents, spentCents, projectedCents })
    expect(running(found).days.map((day) => day.spent)).toEqual([
      [{ categoryId: null, cents: 1_000 }],
      [],
      [],
      [],
      [{ categoryId: null, cents: 7_000 }],
    ])
  })

  it('holds each earlier paycheck to the plan kept for it, or to none', async () => {
    await paidBiweekly()
    await keepPlan(RUNNING, [essentials(60_000)])
    await keepPlan('2026-10-30', [essentials(45_000)])
    await spend('2026-10-10', 500) // Halfway into a pay period, which is left out.
    await spend('2026-10-16', 2_000)
    await spend('2026-11-12', 50_000)
    const { stretches } = await lately()
    expect(stretches).toMatchObject([
      { start: '2026-10-16', end: '2026-10-29', limitCents: null, spentCents: 2_000 },
      { start: '2026-10-30', end: '2026-11-12', limitCents: 45_000, spentCents: 50_000 },
      { start: '2026-11-13', end: '2026-11-26', limitCents: 60_000, spentCents: 0 },
    ])
    expect(stretches.map((one) => one.days.length)).toEqual([14, 14, 5])
    expect(stretches[1]!.projectedCents).toBeNull()
  })
})

describe('get_spending_lately, by the budgets', () => {
  it('reads budget periods against today’s budgets, before a plan is kept', async () => {
    await spend('2026-09-01', 3_000)
    await spend('2026-10-02', 9_000)
    await spend('2026-11-02', 5_000)
    const food = await categoryFor('Groceries', 'grocer')
    await call('update_category', { id: food, budgetCents: 40_000 })
    const found = await lately()
    expect(found.by).toBe('budget')
    expect(found.stretches).toMatchObject([
      { start: '2026-09-01', end: '2026-09-30', limitCents: 40_000, spentCents: 3_000 },
      { start: '2026-10-01', end: '2026-10-31', limitCents: 40_000, spentCents: 9_000 },
      { start: '2026-11-01', end: '2026-11-30', limitCents: 40_000, spentCents: 5_000 },
    ])
  })

  it('says what each category is for and what it usually costs', async () => {
    // $10 of groceries a day for the 61 days before November; $61 once at the arcade,
    // where four other visits were big, but too many alike to be one-offs.
    for (let i = 0; i < 61; i++) await spend(addDays('2026-09-01', i), 1_000)
    await spend('2026-10-20', 6_100, 'ARCADE')
    for (const day of ['2026-09-08', '2026-09-22', '2026-10-06', '2026-10-27'])
      await spend(day, 21_000, 'ARCADE')
    const food = await categoryFor('Groceries', 'grocer')
    const games = await categoryFor('Games', 'arcade')
    const { categories } = await lately()
    expect(categories).toEqual(
      expect.arrayContaining([
        {
          categoryId: food,
          name: 'Groceries',
          job: 'everyday',
          usualCents: 30_000,
          usualSmallCents: 30_000,
        },
        // Over the latest 56 usual days, for a month of 30.
        {
          categoryId: games,
          name: 'Games',
          job: 'fun',
          usualCents: 48_268,
          usualSmallCents: 3_268,
        },
      ]),
    )
    expect(categories).toHaveLength(2)
  })
})

describe('get_spending_lately with nothing planned', () => {
  it('still shows the days, held to nothing', async () => {
    await spend('2026-11-03', 2_500)
    const found = await lately()
    expect(found.by).toBeNull()
    expect(found.categories).toEqual([
      {
        categoryId: null,
        name: 'Not sorted yet',
        job: 'unsorted',
        usualCents: null,
        usualSmallCents: null,
      },
    ])
    expect(found.stretches).toMatchObject([
      { start: '2026-11-01', limitCents: null, spentCents: 2_500, projectedCents: null },
    ])
  })

  it('is quiet before the first transaction', async () => {
    expect(await lately()).toMatchObject({
      by: null,
      categories: [],
      stretches: [{ spentCents: 0 }],
    })
  })
})
