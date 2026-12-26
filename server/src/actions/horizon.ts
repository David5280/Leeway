// The action behind the Horizon: today's best money move, and what it leads to.

import { z } from 'zod'
import { readHorizon } from '../domain/horizon/read.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

/** What get_horizon returns, one part per line. Joined into one description below. */
const HORIZON_PARTS = [
  "The owner's best money move today and what it leads to, worked out by rule with no AI: the next paychecks, the months until the cards and goals are done, and what the same money could add by retirement.",
  'now.moves is what to do today, best first: cover_overdraft, pay_bill (late), pay_debt or save, each with amountCents, mustCents (the part that cannot wait past payday), dueDate, why (reason), keepsFree (it clears a statement that has cost no interest, so it stays that way) and yearlyCents (about what it saves or earns in a year). Lead with the first. now also holds keptCents (kept in checking until payday for bills, essentials, set-asides and new card charges), funLeftCents (theirs to spend, however they like), unplannedCents (cash no plan covers yet) and shortCents (above 0, what cannot wait does not fit: say so first).',
  'nextDollar.uses ranks where a spare dollar earns or saves the most in a year (percent): a statement still free of interest, a debt, investing (a range, never sure) or savings. close means the top two are a toss-up, so either is a fine choice.',
  'paychecks.stretches are today until payday and each paycheck after it, with what is due, everydayCents (essentials, fun money and set-asides) and, in spareCents, what each leaves once the moves are made; tightest is the place of the paycheck with the least to spare. A payment marked estimated is not billed yet.',
  "ahead looks month by month: facts (debts, monthlyCents free each month, goals), choice (toCardsCents and toGoalsCents today, and the owner's order, with cards as one entry, cushion the starter cushion and fund the rest of the emergency fund) and plan (doneIn, the month each is done, 0 for now and null for over 50 years; owedByMonth, savedByMonth and interestCents).",
  "later is what the monthly free money could add by atAge in today's dollars once the list is done, if all of it were invested (addedBand), beside what current savings could come to (alreadyBand). Give both as ranges and say what they rest on, never as a promise. null without a birth year.",
  'paychecks, ahead and later are null without a pay schedule, a usual paycheck or enough to plan from. It assumes pay, bills and budgets stay as they are and new card charges are paid each month; say it is an estimate. It names kinds of moves, never a stock or fund. Read only: the owner moves the money. Amounts are in cents.',
]

export const getHorizonAction = defineAction({
  name: 'get_horizon',
  title: 'Find the best money move',
  description: HORIZON_PARTS.join(' '),
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    return readHorizon(ctx.db, settings, today, ctx.now())
  },
})
