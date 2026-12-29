// The one spending limit (domain/spendingLimit.ts): the paycheck plan's
// spending money while one is kept, the budgets before, and that what is left
// of it is always the figure the rest of Leeway gives. Every name and amount
// is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NO_PAY } from '../src/domain/pay/current.js'
import { keepSplit } from '../src/domain/playbook/keptPlans.js'
import { readPlanState } from '../src/domain/playbook/planHold.js'
import { SPLIT_VERSION, type SplitLine } from '../src/domain/playbook/split.js'
import { line } from '../src/domain/playbook/splitLine.js'
import type { RecentSpending } from '../src/domain/projection.js'
import { getNotificationSettings } from '../src/domain/notifications/settings.js'
import { gatherCandidates } from '../src/domain/notifications/sources.js'
import { getSettings } from '../src/domain/settings.js'
import { chargesAhead, limitOf, type SpendingLimit } from '../src/domain/spendingLimit.js'
import { sum } from '../src/lib/money.js'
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

const cents = (limit: SpendingLimit | null) => limit!.cumulative.map((day) => day.cents)

/** What can be spent now, before it is held to the cash. */
const spendable = async () => (await call('get_budget')).spendable!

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

describe('get_spending_limit, by the paycheck plan', () => {
  it('adds up spending since payday, day by day, against essentials and fun money', async () => {
    await keepPlan([ESSENTIALS, FUN])
    await spend('2026-11-12', 99_900) // The day before payday is the last plan's.
    await spend('2026-11-13', 1_000)
    await spend('2026-11-15', 7_500)
    await spend('2026-11-17', 70_000)
    const limit = await call('get_spending_limit')
    expect(limit).toMatchObject({
      by: 'plan',
      start: '2026-11-13',
      end: '2026-11-26',
      days: 14,
      limitCents: 60_000,
      spentCents: 78_500,
      leftCents: -18_500,
      parts: [{ cents: 78_500 }],
      cumulative: [
        { date: '2026-11-13', cents: 1_000 },
        { date: '2026-11-14', cents: 1_000 },
        { date: '2026-11-15', cents: 8_500 },
        { date: '2026-11-16', cents: 8_500 },
        { date: '2026-11-17', cents: 78_500 },
      ],
    })
    expect(await planLeft()).toBe(60_000 - 78_500)
    expect((await spendable()).planLeftCents).toBe(limit!.leftCents)
  })

  it('warns once past it, in the check-in and the inbox, unless that alert is off', async () => {
    await keepPlan([ESSENTIALS, FUN])
    await spend('2026-11-15', 62_500)
    const message =
      "Spending is $25 past this paycheck's spending money. Anything more through Nov 26 comes out of the next one."
    const told = { topic: 'budget', priority: 'soon', tool: 'get_spending_limit', message }
    expect((await call('get_checkin')).attention).toContainEqual(told)
    const choices = await getNotificationSettings(ctx.db)
    const isIt = ({ kind }: { kind: string }) => kind === 'spending_money'
    expect((await gatherCandidates(ctx, choices)).filter(isIt)).toMatchObject([
      { subject: 'past:2026-11-13', message },
    ])
    const off = { ...choices, kinds: { ...choices.kinds, spending_money: false } }
    expect((await gatherCandidates(ctx, off)).filter(isIt)).toEqual([])
  })

  it('comes down with a refund, and never below nothing spent', async () => {
    await keepPlan([ESSENTIALS, FUN])
    await spend('2026-11-14', -2_000)
    await spend('2026-11-15', 5_000)
    await spend('2026-11-16', -1_000)
    expect(cents(await call('get_spending_limit'))).toEqual([0, 0, 3_000, 2_000, 2_000])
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
    expect(cents(await call('get_spending_limit'))).toEqual([0, 2_500, 2_500, 2_500, 2_500])
    expect(await planLeft()).toBe(60_000 - 2_500)
  })

  it('says where it went by category, the most first, spending with no budget included', async () => {
    const gifts = await call('create_category', { name: 'Presents', color: '#aaaaaa' })
    await keepPlan([ESSENTIALS, FUN])
    await call('update_transaction', { id: await spend('2026-11-14', 9_000), categoryId: gifts.id })
    await spend('2026-11-15', 12_000)
    expect((await call('get_spending_limit'))!.parts).toEqual([
      { categoryId: null, name: 'Not sorted yet', color: null, cents: 12_000 },
      { categoryId: gifts.id, name: 'Presents', color: '#aaaaaa', cents: 9_000 },
    ])
  })

  it('projects to the next payday at the recent rate', async () => {
    await keepPlan([ESSENTIALS, FUN])
    // $280 over the 28 days before today is $10 a day, for today and the 9 days after it.
    await spend('2026-10-20', 18_000)
    await spend('2026-11-14', 10_000)
    expect((await call('get_spending_limit'))!.projectedCents).toBe(10_000 + 10 * 1_000)
  })
})

describe('get_spending_limit, by the budgets', () => {
  it('is null with neither a plan nor a budget', async () => {
    await spend('2026-11-15', 5_000)
    expect(await call('get_spending_limit')).toBeNull()
  })

  it('holds everyday spending in the budget period to the budgets, less what goals set aside', async () => {
    await call('create_category', { name: 'Hobbies', color: '#aaaaaa', budgetCents: 50_000 })
    await call('create_goal', {
      name: 'Road bike',
      targetCents: 60_000,
      targetDate: '2027-04-30',
      setAside: true,
    })
    await spend('2026-10-31', 99_900) // Last month's.
    await spend('2026-11-03', 7_000)
    await spend('2026-11-15', 5_000)
    const { totals } = await call('get_budget')
    const limit = (await call('get_spending_limit'))!
    expect(limit).toMatchObject({
      by: 'budget',
      start: '2026-11-01',
      end: '2026-11-30',
      days: 30,
      limitCents: 50_000 - totals.setAsideCents,
      spentCents: 12_000,
      projectedCents: totals.projectedEverydayCents,
    })
    expect(totals.setAsideCents).toBeGreaterThan(0)
    expect(limit.cumulative).toHaveLength(17)
    // The figure Home starts from.
    expect(limit.leftCents).toBe((await spendable()).budgetLeftCents)
  })
})

describe('chargesAhead', () => {
  const recent = (amountCents: number): Pick<RecentSpending, 'scheduled'> => ({
    scheduled: [{ categoryId: 'home', cadence: 'month', nextDate: '2026-11-20', amountCents }],
  })
  const ahead = (cents: number, paidCents: number) =>
    chargesAhead(recent(cents), '2026-11-27', [{ categoryId: 'home', amountCents: paidCents }])

  it('leaves out a bill the plan pays on a line of its own, never more than was expected', () => {
    expect(ahead(9_000, 6_000)).toEqual([{ categoryId: 'home', amountCents: 3_000 }])
    expect(ahead(5_000, 6_000)).toEqual([{ categoryId: 'home', amountCents: 0 }])
  })

  it('takes nothing off for a bill never seen to repeat', () => {
    const other = [{ categoryId: 'other', amountCents: 4_000 }]
    expect(chargesAhead(recent(9_000), '2026-11-27', other)).toEqual([
      { categoryId: 'home', amountCents: 9_000 },
    ])
  })
})

describe('limitOf', () => {
  it('counts what refunds gave back, so the parts add up, leaves out nothing spent and names ties in order', () => {
    const limit = limitOf(
      {
        by: 'plan',
        window: { start: '2026-11-13', end: '2026-11-27' },
        limitCents: 10_000,
        projectedCents: 9_000,
        byDay: [
          {
            spentCents: 4_000,
            byCategory: new Map<string | null, number>([
              ['b', 2_000],
              ['refunded', -1_000],
              ['even', 0],
              ['a', 2_000],
              [null, 1_000],
            ]),
          },
        ],
      },
      new Map([
        ['a', { name: 'Art', color: '#111111' }],
        ['b', { name: 'Books', color: '#222222' }],
        ['refunded', { name: 'Clothes', color: '#333333' }],
      ]),
    )
    expect(limit.parts.map((part) => part.name)).toEqual([
      'Art',
      'Books',
      'Not sorted yet',
      'Clothes',
    ])
    expect(limit.parts.map((part) => part.color)).toEqual(['#111111', '#222222', null, '#333333'])
    expect(sum(limit.parts.map((part) => part.cents))).toBe(limit.spentCents)
    expect(limit.leftCents).toBe(6_000)
  })
})
