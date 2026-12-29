// Actions for the bigger picture: net worth, debt payoff and cash until payday.

import { z } from 'zod'
import { readBelowZero } from '../domain/belowZeroSource.js'
import { cashPath, lowestPoint } from '../domain/cashPath.js'
import { budgetSummaryWithRoom } from '../domain/budgetRoom.js'
import { debtPayoff } from '../domain/debtPayoff.js'
import { getNetWorth } from '../domain/netWorth.js'
import { readWorthMoves } from '../domain/netWorthMoves.js'
import { getAccountHistory } from '../domain/accountHistory.js'
import { readLoansLeftOut } from '../domain/readLoansLeftOut.js'
import { recentBalances } from '../domain/recentBalances.js'
import { defineAction } from './action.js'
import { settingsAndToday, today } from './today.js'

/** What net worth and the payoff plans can't count, said the same by both. */
const LEFT_OUT =
  'leftOut lists the loans Leeway knows only by their monthly bill, so what is left on them is in none of this: say so beside the figure, and never call the owner debt free while one is there. isLoan is false for a bill that may be a loan or a lease: ask which before calling it either, and save the answer with update_bill (financing). Once the owner says what is left on a loan, add it with add_owned_or_owed. A lease has nothing left to owe, only an end.'

export const getNetWorthAction = defineAction({
  name: 'get_net_worth',
  title: 'Get net worth',
  description: `Net worth from counted accounts: assets minus what is owed on cards and loans, in cents (a home or vehicle owned with someone else, and the loan tied to it, count at the owner's share), plus its history (one point per day a balance changed) over the last days asked for. Before Leeway first saw a balance, history is estimated: bank and card balances walked back through their transactions, and investment, loan and hand-kept accounts held at their first recorded balance. Points dated before estimatedBefore are such estimates (null when none are); say so when quoting them. historyStart is the first day history reaches, so a longer range shows nothing more. ${LEFT_OUT}`,
  input: z.object({ days: z.number().int().min(7).max(3660).default(365) }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { days }) => {
    const day = await today(ctx)
    const [worth, leftOut] = await Promise.all([
      getNetWorth(ctx.db, day, days, { estimate: true }),
      readLoansLeftOut(ctx.db, day),
    ])
    return { ...worth, leftOut }
  },
})

export const getWorthMovesAction = defineAction({
  name: 'get_worth_moves',
  title: 'What moved net worth',
  description:
    'Why net worth changed over the last year, or since investments were first seen when that is later (since): how much of it the market did, and how much came from the money of the owner. beforeCents plus marketCents (growth and dividends, beyond what was put in), addedCents (put into investments, less taken out), cashCents (bank accounts), owedCents (cards and loans, below 0 when more is owed) and otherCents (a home, a car, anything kept by hand) is nowCents: each is its effect on net worth. unseenDeposits is true when an investment account does not share what is put in, so marketCents may hold some of that: say so. Null with no investments, or fewer than two weeks of them. A rising market can hide debt that grows, so say what the change is without marketCents. Never present past growth as a promise. Amounts are in cents.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => readWorthMoves(ctx.db, await today(ctx)),
})

export const getAccountHistoryAction = defineAction({
  name: 'get_account_history',
  title: 'See an account over time',
  description:
    "One account's balance over the last `days`, one point per day it changed, oldest first, in cents (what is owed, for a card or loan). A bank or card balance from before Leeway first saw it is walked back through its transactions: points dated before estimatedBefore are such estimates (null when none are).",
  input: z.object({
    accountId: z.uuid(),
    days: z.number().int().min(7).max(3660).default(365),
  }),
  scope: 'read',
  surface: 'app',
  run: async (ctx, { accountId, days }) =>
    getAccountHistory(ctx.db, await today(ctx), accountId, days),
})

export const listRecentBalancesAction = defineAction({
  name: 'list_recent_balances',
  title: 'List recent balances',
  description:
    "Each account's balance once a day over the last 30 days, oldest first, for the line on its card.",
  input: z.object({}),
  scope: 'read',
  surface: 'app',
  run: async (ctx) => recentBalances(ctx.db, await today(ctx)),
})

export const planDebtPayoffAction = defineAction({
  name: 'plan_debt_payoff',
  title: 'Plan paying off debt',
  description: `Payoff plans for counted credit cards and loans with a balance, paying every minimum plus an extra a month. Compares avalanche (highest rate first, least interest), snowball (smallest balance first, quickest wins) and minimums only: months to debt-free, the date, total interest and when each debt clears. Debts missing an APR (or, for loans, a payment) are listed under needsDetails and left out; set them with update_account (aprPercent, minimumPaymentCents). Each debt is planned from carriedCents, what it carried from its latest statement (a card paid in full carries nothing): newer charges are spending this month, paid from the budget. With a money plan every date starts from what is owed once the payment that plan makes today is in, as get_horizon does. A card minimum in the plans is the usual 1% plus interest, at least $25, falling as the balance does; minimumsCents is what the banks ask this month. The money plan (get_money_plan) plans the same way, so the dates agree. Without extraCents the plans pay the extra the owner's money plan pays the cards this month (extraCents in the result says what was used). yourPlan is the owner's own card plan (cardPlan: split, statement or minimums, as get_money_plan names them), with debtFreeDate, months, totalInterestCents and monthlyPaymentCents: the one debt-free date to give the owner, the same on every screen (null without a money plan or with no card worth paying down early). costs are the yearly costs it pays before that date (amountCents, inMonths from today), which no bill tracks and nothing is saved for: say them beside the date. chosen is the strategy the money plan of the owner pays extra by (update_settings savingsPlan.payoffOrder: rate is avalanche, balance is snowball); lead with it. This only plans; it never makes a payment. ${LEFT_OUT}`,
  input: z.object({ extraCents: z.number().int().min(0).max(100_000_000).optional() }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { extraCents }) => {
    const { settings, today } = await settingsAndToday(ctx)
    const [plans, leftOut] = await Promise.all([
      debtPayoff(ctx.db, settings, today, ctx.now(), extraCents),
      readLoansLeftOut(ctx.db, today),
    ])
    return { ...plans, leftOut }
  },
})

export const getCashFlowAction = defineAction({
  name: 'get_cash_flow',
  title: 'Get cash until payday',
  description:
    "Safe to spend until payday, the one figure every screen and summary uses: cash in counted checking accounts (the lower of available balance and balance, plus deposits still pending from the last week, such as a paycheck on payday; savings, investments and retirement are left out), less every unpaid bill due before the next payday (an overdue one included; one due on payday itself is left to the paycheck that lands that day, as in the paycheck plan, unless no pay is known; a bill last paid with a credit card is in cardBills instead, since that card's payment, counted at its minimum, is what leaves checking), less what an overdrawn account needs to get back to zero (overdraftCents), less what the owner's money plan still sends from checking this pay period (planHeldCents, each step in planHeld: card payments beyond the minimums already in the bills, the emergency fund, goals and savings, from the paycheck split kept for the pay period, less what already went toward each), less what was put on credit cards since the last payday (cardChargesCents, each card in cardCharges, counted from cardChargesSince: purchases, fees and interest less refunds, pending ones included, payments to the card left out, and never more than the card is still owed beyond what the bills and the plan already hold for it), less the bills still to be charged to a card before payday (cardBillsCents, each in cardBills with its dueDate, cardId and cardName; once charged, a bill is one of the card charges instead). safeCents is never below zero; uncoveredCents says how far all of these together outrun the cash, so when it is above zero nothing is safe to spend, and say why. shortfallCents says how far the bills and overdrafts alone outrun the cash; the plan's hold and what goes on cards never add to it. perDayCents is safeCents per day until payday, counting today: daysToSpend days, never fewer than one. paydaySource says where the payday came from: the paycheck budget period (exact), the main employer's next paycheck, the employer paying the most a month (detected_income, with expectedPayCents; paydayEstimate is true while its cadence is unconfirmed, from one paycheck or paydays that fit two cadences, and the payday is then the later, cautious reading), or the end of the budget period when no employer is paying yet. Pay the owner entered (set_pay) stands in for the main employer's paycheck. Spending from the budget is not subtracted. planSpendingLeftCents is the paycheck split's essentials and fun money less what was spent since payday (null before a split is kept). spendable is get_budget's: that spending money (or the budget's room before a split is kept) held to this figure, leadCents and perDayCents being what the owner's dashboard leads with and what to quote. belowZero is null while checking lasts until payday; otherwise it says when checking first goes below zero (date, today with now true when it already is), the bills that take it there, shortCents (the shortfall) and cover: amountCents (rounded up to $10) to move into checking by byDate, and fromAccountName, the savings account holding enough, or null when none does. It is worked out from these same figures, so it always agrees with safeCents and shortfallCents. path is checking from today to payday as the bills come out, each point a date, cents and the bills due that day (an overdue one today; the plan's hold, what goes on cards and day to day spending left out), and lowest is its lowest point: the one line every screen draws, and the one belowZero reads. Suggestions only: Leeway never moves money. Amounts are in cents.",
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings } = await settingsAndToday(ctx)
    const { budget, cashFlow } = await budgetSummaryWithRoom(ctx.db, settings, ctx.now())
    const belowZero = await readBelowZero(ctx.db, cashFlow)
    const path = cashPath(cashFlow)
    return { ...cashFlow, spendable: budget.spendable, belowZero, path, lowest: lowestPoint(path) }
  },
})
