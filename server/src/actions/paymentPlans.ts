// Actions for purchases paid off in monthly parts at 0% on a credit card.

import { z } from 'zod'
import { getAccount } from '../domain/accounts.js'
import { addPlan, planInputSchema, refusePlan, removePlan } from '../domain/paymentPlans/store.js'
import { readPaymentPlans } from '../domain/paymentPlans/view.js'
import { defineAction } from './action.js'
import { today } from './today.js'

export const listPaymentPlansAction = defineAction({
  name: 'list_payment_plans',
  title: 'List 0% payment plans',
  description:
    'Purchases on credit cards paid off in equal monthly parts at 0%, such as a 12 month offer from a store. Banks do not say which purchases are on one, so only the owner can. plans: each with its card, amountCents in all, months, monthlyCents (asked for inside the minimum of the card), paymentsLeft and laterCents (what no statement has asked for yet) and lastDueOn. The later part costs no interest and is left out of what the card needs to stay free of interest, so paying it early saves nothing: extra money does more on a card that charges. asking: a purchase that makes the minimum of its card add up as a plan would, or null. It can be chance, so ask the owner and never assume it. purchases: ones big enough for a plan, newest first. Amounts are in cents.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => readPaymentPlans(ctx.db, await today(ctx)),
})

export const addPaymentPlanAction = defineAction({
  name: 'add_payment_plan',
  title: 'Add a 0% payment plan',
  description:
    'Keeps a purchase as paid off in equal monthly parts at 0% on its credit card: accountId, a short name for it, amountCents (the whole purchase), months, and startedOn (the day of the purchase). Only when the owner says it is on one, with the months they give: every card amount, the paycheck plan and the payoff dates then leave its later payments out. For a plan that charges interest, do not use this. Returns the plan. Nothing moves money.',
  input: planInputSchema,
  scope: 'write',
  surface: 'all',
  run: async (ctx, input) =>
    addPlan(ctx.db, await getAccount(ctx.db, input.accountId), input, await today(ctx)),
})

export const removePaymentPlanAction = defineAction({
  name: 'remove_payment_plan',
  title: 'Remove a 0% payment plan',
  description:
    'Takes a payment plan off by its id from list_payment_plans, so the whole statement of its card counts again. For one entered by mistake or paid off early.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { id }) => {
    await removePlan(ctx.db, id)
    return { removed: true }
  },
})

export const refusePaymentPlanAction = defineAction({
  name: 'refuse_payment_plan',
  title: 'Say a purchase is on no plan',
  description:
    'Stops asking whether a purchase is on a 0% payment plan, by its transactionId from list_payment_plans.',
  input: z.object({ transactionId: z.uuid() }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { transactionId }) => {
    await refusePlan(ctx.db, transactionId)
    return { refused: true }
  },
})

/** The payment plan actions, in the order the action list shows them. */
export const paymentPlanActions = [
  listPaymentPlansAction,
  addPaymentPlanAction,
  removePaymentPlanAction,
  refusePaymentPlanAction,
] as const
