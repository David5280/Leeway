// Read-only insights: trends, budget suggestions, top merchants and spending pace.

import { z } from 'zod'
import { readAvoidableFees } from '../domain/avoidableFees.js'
import { readBigThings } from '../domain/bigThings.js'
import { budgetSummary } from '../domain/budgetReport.js'
import { readCardYearFees } from '../domain/cardYearFees.js'
import { categoryInputSchema } from '../domain/categories.js'
import {
  spendingPace,
  suggestBudgets,
  suggestForPlannedCategories,
  trends,
} from '../domain/insights.js'
import { topMerchants } from '../domain/merchantTotals.js'
import { monthlyTotals } from '../domain/monthlyTotals.js'
import { readOutsideMoney } from '../domain/outsideMoney.js'
import { RATE_GUARD_FOR_AI } from '../domain/savings/rate.js'
import { savingsRates } from '../domain/savingsRates.js'
import { getSettings } from '../domain/settings.js'
import { readShopAround } from '../domain/shopAround.js'
import { readSpendingDrivers } from '../domain/spendingDrivers.js'
import { readUsualMonth } from '../domain/surplus.js'
import { isoDateSchema } from '../lib/schemas.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

const offset = z.number().int().min(-120).max(12).default(0)

export const getTrendsAction = defineAction({
  name: 'get_trends',
  title: 'Spending over time',
  description:
    'Spending, income and per-category totals for each of the last N budget periods, oldest first, ending with the current period. budgetedSpentCents is the part of spentCents in categories with a budget today, the part to compare with the budget total (get_budget totals.budgetedCents); the rest is spending outside any budget. Use it to compare months, spot creep, and explain changes.',
  input: z.object({ periods: z.number().int().min(2).max(36).default(6) }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { periods }) => trends(ctx.db, await getSettings(ctx.db), ctx.now(), periods),
})

export const getMonthlyTotalsAction = defineAction({
  name: 'get_monthly_totals',
  title: 'Money in and out by month',
  description:
    'Spending, income and per-category totals for each of the last N calendar months (months), oldest first, ending with the current month (current: true, totals so far). Transfers between your own accounts count as neither, filed or not: two unfiled lines of the same amount, out of one own account and into another within a few days, are one move. Other unfiled money counts by sign: purchases (and other money out) in spentCents, deposits and refunds in unfiledInCents, never in incomeCents. incomeCents is money filed as income, which can hold money from people, refunds and other deposits that are not pay: it is not pay, and the savings rate divides by paychecks alone (get_savings_rates). Money in on the chart is incomeCents plus unfiledInCents. firstTransactionDate is where the bank history starts: a month that began before it holds only part of its money, so never compare it with whole months. usual is a typical month: the pay from the employers paying now (payEstimated while a cadence is unconfirmed), usual spending (everyday spending over the last ordinary weeks, the tracked bills as they are now, and a share of a year of big purchases, yearly costs and holidays, so it can run above a quiet month) and what the two leave (keptCents), the same figures as get_financial_profile and when_can_i_afford; null without pay or enough history. Use it for month-by-month questions whatever the budget period is.',
  input: z.object({ months: z.number().int().min(2).max(36).default(12) }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { months }) => {
    const settings = await getSettings(ctx.db)
    // One at a time: db may be a transaction's client, which runs one query at once.
    const totals = await monthlyTotals(ctx.db, settings, ctx.now(), months)
    return { ...totals, usual: await readUsualMonth(ctx.db, settings, ctx.now()) }
  },
})

export const getOutsideMoneyAction = defineAction({
  name: 'get_outside_money',
  title: 'Money in from outside',
  description:
    "Money that came in from start to end (inclusive) and counts as no income because it is filed as a transfer, but whose other side is in no account Leeway knows: a loan paid out, savings moved from another bank, something sold, a card paid by someone else. totalCents and count are all of it, biggest the largest few (amounts are negative, money in). Use it to say what covered a stretch where more went out than came in (get_monthly_totals), and never call it income. What each was is the owner's to say: if one was pay, offer to file it as income with update_transaction.",
  input: z.object({ start: isoDateSchema, end: isoDateSchema }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, range) => readOutsideMoney(ctx.db, range),
})

export const getSavingsRatesAction = defineAction({
  name: 'get_savings_rates',
  title: 'Savings rate by month',
  description: `The savings rate for each of the last N calendar months, oldest first, ending with the current month (current: true, so far): money moved to savings and investments, plus the payroll deductions Leeway knows (pension contributions the owner entered, and the 401(k), 457 or 403(b) a paystub from the last six months shows), each counted from when it is known to begin and in the current month only for the pay seen so far, as a whole percent of that month's pay. A month the bank history starts partway through is left off. note says, in words for the owner, what was counted and what was not. percent is null when pay or any saving is unknown; never read that as saving nothing. usual is the rate of a usual month, percent with savedMonthlyCents out of payMonthlyCents (null when pay or saving is unknown): the same rate get_financial_profile, summarize_savings and get_checkin give and every screen shows, so quote it for "what do I usually save". targetPercent is the owner's own target, or null when they set none. A month's pay is the paychecks that landed in it, never money from people, refunds or transfers in; payEstimated is true while an employer paying now has a cadence still unconfirmed (one paycheck, or paydays that fit two cadences), so say the current month's rate is an estimate. ${RATE_GUARD_FOR_AI}`,
  input: z.object({ months: z.number().int().min(2).max(12).default(6) }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { months }) =>
    savingsRates(ctx.db, await getSettings(ctx.db), ctx.now(), months),
})

export const suggestBudgetsAction = defineAction({
  name: 'suggest_budgets',
  title: 'Suggest budgets',
  description:
    'Monthly budget suggestions per spending category, from the average of the last three full months, rounded up to a tidy number. Nothing is changed; use update_category to apply one.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => suggestBudgets(ctx.db, await getSettings(ctx.db), ctx.now()),
})

export const suggestStarterBudgetsAction = defineAction({
  name: 'suggest_starter_budgets',
  title: 'Suggest budgets for new categories',
  description:
    'For categories not created yet (first-run setup), the monthly average spent in each over the last three months, by bank category.',
  input: z.object({ categories: z.array(categoryInputSchema).max(100) }),
  scope: 'read',
  surface: 'app',
  run: async (ctx, { categories }) =>
    suggestForPlannedCategories(ctx.db, await getSettings(ctx.db), ctx.now(), categories),
})

export const topMerchantsAction = defineAction({
  name: 'top_merchants',
  title: 'Top merchants',
  description:
    'Where the money went in a budget period, by merchant, biggest first. Lines the bank sent with no readable merchant are left out.',
  input: z.object({ offset, limit: z.number().int().min(1).max(50).default(8) }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { offset, limit }) =>
    topMerchants(ctx.db, await getSettings(ctx.db), ctx.now(), offset, limit),
})

export const getSpendingPaceAction = defineAction({
  name: 'get_spending_pace',
  title: 'Spending pace',
  description:
    'Day-by-day running total of flexible spending (budgeted categories that track pace) in a period, with the combined budget and an end-of-period projection: spent so far plus the daily rate over the last 28 days (or the history there is) for each day left.',
  input: z.object({ offset }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { offset }) => {
    const settings = await getSettings(ctx.db)
    const summary = await budgetSummary(ctx.db, settings, ctx.now(), offset)
    const flexible = new Map(
      summary.categories
        .filter((c) => c.kind === 'expense' && c.budgetCents !== null && c.pace !== null)
        .map((c) => [c.categoryId, c.budgetCents!]),
    )
    return spendingPace(ctx.db, settings, ctx.now(), offset, flexible)
  },
})

export const getAvoidableFeesAction = defineAction({
  name: 'get_avoidable_fees',
  title: 'Bank fees nobody has to pay',
  description:
    "What the owner's banks charged over the last twelve months (since) for things that can be avoided, one of fees for each kind on each account, the dearest first: monthly (a charge for having the account: close it, or meet what the bank asks to waive it), late (a card or loan payment after its due date: autopay for the minimum), overdraft (spending or a payment past the balance), atm (another bank's cash machine) and foreign (a card used abroad). totalCents is less any given back, count how many times it was charged, lastOn the last time, and still whether that was lately, so more is likely; when still is false, say it has stopped. Banks often give back a late or overdraft fee when asked. Interest (get_card_interest) and yearly card fees are not in it. Never shame. Amounts are in cents.",
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { today } = await settingsAndToday(ctx)
    return readAvoidableFees(ctx.db, today)
  },
})

export const getCardYearFeesAction = defineAction({
  name: 'get_card_year_fees',
  title: 'What a card with a yearly fee costs',
  description:
    'Each credit card with a yearly fee, the one that costs the most first: feeCents and paidOn are the last one, beforeCents the one a year earlier (null when not seen), nextOn about when the next comes, credits what the card gave back since by name (a travel or dining credit), creditsCents their sum, and costCents the fee less them, below 0 when they came to more. Points, lounges and perks used without a charge never show, so ask what those are worth to the owner before calling a card not worth it. When it is not, suggest asking the bank, before nextOn, about changing to one of its cards with no yearly fee, which most often keeps the account open. A credit not used yet is worth using only on something they would buy anyway. Empty with no such card. Amounts are in cents.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { today } = await settingsAndToday(ctx)
    return readCardYearFees(ctx.db, today)
  },
})

export const getShopAroundAction = defineAction({
  name: 'get_shop_around',
  title: 'Steady costs worth a quote elsewhere',
  description:
    'Insurance, internet and phone the owner pays on repeat, tracked as a bill or not, the dearest a year first: other companies sell the same, so a better price costs them nothing they enjoy. Each has kind, monthlyCents (what a month of it costs now), beforeMonthlyCents (around a year ago, null when not seen), yearlyCents and every payment looked at (payments, oldest first). Lead with one that rose the most: ask for quotes with the same cover or speed, then ask the company they have to match it. A price can rise for a reason of their own, like a car or a driver added, so ask before calling it a bad deal, and never promise what a quote would save. Amounts are in cents.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { today } = await settingsAndToday(ctx)
    return readShopAround(ctx.db, today)
  },
})

export const getSpendingDriversAction = defineAction({
  name: 'get_spending_drivers',
  title: 'Why spending changed',
  description:
    'Whether everyday spending changed because the owner buys more often or pays more each time: the last days ordinary days (since.now) beside as many before them (since.before), with bills, the holidays and one-off purchases left out. changeCents is the whole change, and each of drivers one category, the biggest change first, up or down: its changeCents is oftenCents (buying more or less often) plus priceCents (each purchase costing more or less), with count purchases at eachCents in now and before. All changes are per month, below 0 for less. Use it for "why am I spending more?": more often is a habit to choose about, a higher price is a reason to shop around, and a drop deserves credit. drivers is empty when nothing moved much, and change is null until the history holds both stretches. Never shame. Amounts are in cents.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    return { change: await readSpendingDrivers(ctx.db, settings, today) }
  },
})

export const getBigThingsAction = defineAction({
  name: 'get_big_things',
  title: 'The big things a year paid for',
  description:
    'Each single purchase or fee of leastCents or more in a calendar year (year), so far when it is still running: things in the order they came, with name, date and amountCents, and what they come to in all (totalCents). Bills, transfers, interest and loan payments are left out, and so is anything given back whole. Each one feels like an exception, but together they come most months, so aMonthCents, what they average, is what to leave room for (null while there are too few days to say). Use it for "where did the money go this year?" or before planning a big purchase. Never shame: these are choices the owner made. Amounts are in cents.',
  input: z.object({ year: z.number().int().min(2000).max(2100) }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { year }) => {
    const { today } = await settingsAndToday(ctx)
    return readBigThings(ctx.db, year, today)
  },
})

export const insightsActions = [
  getBigThingsAction,
  getTrendsAction,
  getMonthlyTotalsAction,
  getOutsideMoneyAction,
  getAvoidableFeesAction,
  getCardYearFeesAction,
  getShopAroundAction,
  getSpendingDriversAction,
  getSavingsRatesAction,
  getSpendingPaceAction,
  topMerchantsAction,
  suggestBudgetsAction,
  suggestStarterBudgetsAction,
]
