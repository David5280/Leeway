// The paycheck plan's spending money day by day (playbook/planSpending.ts):
// the line This month draws against the plan, and that it always ends on the
// figure the rest of Leeway gives. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NO_PAY } from '../src/domain/pay/current.js'
import { keepSplit } from '../src/domain/playbook/keptPlans.js'
import { readPlanState } from '../src/domain/playbook/planHold.js'
import type { PlanSpending } from '../src/domain/playbook/planSpending.js'
import { SPLIT_VERSION, type SplitLine } from '../src/domain/playbook/split.js'
import { line } from '../src/domain/playbook/splitLine.js'
import { getSettings } from '../src/domain/settings.js'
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
const TODAY = '2026-11-17'
const RUNNING = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }

const ESSENTIALS = line({
  kind: 'essentials',
  label: 'Essentials',
  amountCents: 40_000,
  reason: '',
})
const FUN = line({ kind: 'fun', label: 'Fun money', amountCents: 20_000, reason: '' })

let checking: string

const keepPlan = (lines: SplitLine[]) =>
  keepSplit(ctx.db, RUNNING, {
    version: SPLIT_VERSION,
    ...CHOICE,
    paycheckCents: 200_000,
    carriedCents: 0,
    lines,
    shortCents: 0,
    funCategoryIds: [],
  })

const spend = (date: string, amountCents: number, name = 'GROCER') =>
  insertBankTransaction(ctx.db, checking, { date, name, amountCents, primary: 'FOOD_AND_DRINK' })

const cents = (spending: PlanSpending | null) => spending!.cumulative.map((day) => day.cents)

/** What the rest of Leeway says is left of the plan. */
const planLeft = async () =>
  (await readPlanState(ctx.db, await getSettings(ctx.db), TODAY, [], NO_PAY)).spendingLeftCents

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

describe('get_plan_spending', () => {
  it('is null before a plan is kept', async () => {
    expect(await call('get_plan_spending')).toBeNull()
  })

  it('adds up spending since payday, day by day, against essentials and fun money', async () => {
    await keepPlan([ESSENTIALS, FUN])
    await spend('2026-11-12', 99_900) // The day before payday is the last plan's.
    await spend('2026-11-13', 1_000)
    await spend('2026-11-15', 7_500)
    await spend('2026-11-17', 70_000)
    const spending = await call('get_plan_spending')
    expect(spending).toEqual({
      start: '2026-11-13',
      end: '2026-11-26',
      days: 14,
      plannedCents: 60_000,
      cumulative: [
        { date: '2026-11-13', cents: 1_000 },
        { date: '2026-11-14', cents: 1_000 },
        { date: '2026-11-15', cents: 8_500 },
        { date: '2026-11-16', cents: 8_500 },
        { date: '2026-11-17', cents: 78_500 },
      ],
    })
    expect(await planLeft()).toBe(60_000 - 78_500)
  })

  it('comes down with a refund, and never below nothing spent', async () => {
    await keepPlan([ESSENTIALS, FUN])
    await spend('2026-11-14', -2_000)
    await spend('2026-11-15', 5_000)
    await spend('2026-11-16', -1_000)
    expect(cents(await call('get_plan_spending'))).toEqual([0, 0, 3_000, 2_000, 2_000])
    expect(await planLeft()).toBe(60_000 - 2_000)
  })

  it('leaves out a bill the plan pays on a line of its own, from the day it is paid', async () => {
    await call('create_bill', {
      name: 'Meal kit',
      amountCents: 6_000,
      cadence: 'month',
      anchorDate: '2026-11-16',
      matchPattern: 'meal kit',
    })
    const bill = line({
      kind: 'bill',
      label: 'Meal kit',
      amountCents: 6_000,
      reason: '',
      dueDate: '2026-11-16',
    })
    await keepPlan([bill, ESSENTIALS, FUN])
    await spend('2026-11-14', 2_500)
    await spend('2026-11-16', 6_000, 'MEAL KIT CO')
    expect(cents(await call('get_plan_spending'))).toEqual([0, 2_500, 2_500, 2_500, 2_500])
    expect(await planLeft()).toBe(60_000 - 2_500)
  })
})
