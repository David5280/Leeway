// The budget for a period, with alerts and a comparison to the period before.

import { z } from 'zod'
import { budgetReportWithRoom } from '../domain/budgetRoom.js'
import { getSettings } from '../domain/settings.js'
import { readSpendingLately } from '../domain/spendingLately.js'
import { readSpendingLimit } from '../domain/spendingLimit.js'
import { defineAction } from './action.js'

export const getBudgetAction = defineAction({
  name: 'get_budget',
  title: 'Get the budget',
  description:
    "The budget for a period (offset 0 is the current one, -1 the previous): each category's budget, spending, what is left, pace and end-of-period projection (spent so far plus the daily rate over the last 28 days for each day left), totals, alerts for categories over, near their limit, or ahead of pace, and spending in the previous period (in full and up to the same day). For the current period, spendable says what can be spent now: while a paycheck plan is kept for the pay period, its spending money left (planLeftCents: essentials and fun money less what was spent since payday), else the budget's room (budgetLeftCents: what the budgets hold less all spending, categories without a budget and unsorted spending included, and what goals set aside; spending in a category with no budget that a tracked bill is filed under, status bills, is left out, as safe to spend holds bills) held to what is safe to spend before payday (safeCents: available cash in checking, less bills due before payday, any overdraft, what the money plan holds, what was put on cards since payday (cardChargesCents) and the bills still to go on them before the next (cardBillsCents), never below zero; shortfallCents when the bills do not fit). leadCents is the lesser of the room and safe to spend and the figure to quote, and limitedBy says which: plan, budget, cash, or none with neither a budget nor a checking balance (cashKnown false), when nothing is known to spend and leadCents of 0 must never be quoted as $0; with perDayCents what that is a day (the lesser of the room a day and the cash's until payday), spread over daysToSpend days counting today (quote these days beside it, never period.daysToSpend), and daysToPayday the days until payday; note is the one line the owner sees when the cash leads or falls short, and totals.safePerDayCents equals perDayCents. Amounts are in cents.",
  input: z.object({ offset: z.number().int().min(-120).max(12).default(0) }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { offset }) =>
    budgetReportWithRoom(ctx.db, await getSettings(ctx.db), ctx.now(), offset),
})

export const getSpendingLimitAction = defineAction({
  name: 'get_spending_limit',
  title: 'Get the spending limit',
  description:
    "The one limit on everyday spending, and how it is going: quote it for how much is spent, left or over in all, never the budgets' total beside it. by says which it is: plan, the kept paycheck plan's essentials and fun money, from payday (start) to the day before the next (end); or budget before a plan is kept, what the budgets hold less what goals set aside, for the budget period. spentCents counts every category, with a budget or without, and unsorted spending; bills are left out. leftCents is limitCents less spentCents, below zero once past it (say how far over): get_budget's spendable starts from it and holds it to the cash. projectedCents is what will be spent by the end: spent so far, the last 28 days' rate for each day left and the repeating charges and tracked bills still to come. cumulative is what was spent by the end of each day so far, and parts where it went by category, the most first and one with more refunded than spent below 0. null with neither a plan nor a budget. Amounts are in cents.",
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => readSpendingLimit(ctx.db, await getSettings(ctx.db), ctx.now()),
})

/** What get_spending_lately returns, one part per line. */
const LATELY_PARTS = [
  'Everyday spending day by day and category by category, for the stretch running now and up to six before it, oldest first. A stretch is a pay period while a paycheck plan is kept (by plan) and a budget period otherwise (by budget, or null with neither a plan nor a budget). Bills are left out. Use it for what a day or a paycheck went to, and for what is running higher or lower than usual.',
  "Each stretch runs from start through end, with limitCents (what it was held to; null where nothing was planned, and today's budgets for past budget periods), spentCents, projectedCents (what will be spent by its end; null once it is over) and days: each day so far with what was spent in each category, below zero where refunds outran it.",
  'categories names each one with its job (everyday for essentials, fun, or unsorted) and usualCents, what a whole stretch as long as the running one usually costs there: from the 56 days before it, holidays and one-off purchases left out; null with too few such days. For part of a stretch, take the same part of it. usualSmallCents is the part of usualCents in purchases too small to be one of get_big_things, so the two never hold the same dollar.',
  'The running stretch is the one get_spending_limit gives. Read only. Amounts are in cents.',
]

export const getSpendingLatelyAction = defineAction({
  name: 'get_spending_lately',
  title: 'See spending day by day',
  description: LATELY_PARTS.join(' '),
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => readSpendingLately(ctx.db, await getSettings(ctx.db), ctx.now()),
})
