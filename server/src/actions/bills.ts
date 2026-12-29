// Actions for bills, subscriptions and recurring charges found in history.

import { z } from 'zod'
import {
  billInputSchema,
  billPatchSchema,
  createBill,
  deleteBill,
  getBill,
  hasEnded,
  listEveryBill,
  updateBill,
} from '../domain/bills.js'
import { listAccounts } from '../domain/accounts.js'
import { readBillDays } from '../domain/billDays.js'
import { markBillPaid } from '../domain/billMarks.js'
import { cancelBill } from '../domain/cancelBill.js'
import { billOfTransaction } from '../domain/billPayments.js'
import { paymentsDue } from '../domain/liabilities/cardDue.js'
import { dismissRecurring, untrackedRecurring } from '../domain/untrackedRecurring.js'
import { trackRecurring } from '../domain/trackRecurring.js'
import { defineAction } from './action.js'
import { isoDateSchema } from '../lib/schemas.js'
import { today } from './today.js'

const BILLS_EXPLAINED =
  "Amounts are in cents. amountCents is what the next payment is likely to be. averageCents is what one comes to on average over a year, for a bill that swings with the season like heating (null for a steady one): monthlyCents, the budgets and every month ahead count on it, and its payments are taken as varying. learnedAverageCents is the same, worked out by Leeway from the last year of a varying bill's own payments, and counted on when averageCents is null; null for a steady bill or with less than a year to go by. Set averageCents only to a figure the owner gives or one worked out from a year of its statements. cadence is week, biweek, semimonth, month, quarter or year, repeating from anchorDate (the first due date to track). A transaction whose name, as list_transactions shows it, contains matchPattern (case, digits and punctuation ignored) counts as paying the bill; reads is shown_name for such bills, and bank_text for one the owner set up in the app to read the bank text. A bill with no matchPattern but a categoryId counts a payment filed under that category for exactly its amount. status is paid, on_its_way (an autopay bill just due whose payment the bank has yet to show: still held back from safe to spend, for 5 days at most), overdue (only the latest due date, and for autopay only after those days and when the payment before it did show, so it may have failed; one with neither stays overdue until marked paid with mark_bill_paid), due_soon (within 7 days) or upcoming. lastDueOn is the day a bill that ends, like a car loan, has its last payment due, null for one that goes on; paymentsLeft counts the ones left. After the last one the bill is due no more. financing is what the owner says a bill pays off (loan, lease or neither), null until they do; set it only to what they say. Nothing here pays a bill."

export const listBillsAction = defineAction({
  name: 'list_bills',
  title: 'List bills',
  description: `Bills and subscriptions still to pay, soonest due first, each with its next due date, status, last payment found and monthly cost, plus monthly totals. ended lists those that have had their last payment, which count nowhere. cardPayments lists what each credit card still owes toward its next payment, from its bank: minimumCents still owed toward the minimum, statementCents still owed toward the statement balance (paying it by dueDate leaves a card no interest), and overdue. Safe to spend counts those due by payday as bills. ${BILLS_EXPLAINED}`,
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const day = await today(ctx)
    const every = await listEveryBill(ctx.db, day)
    const bills = every.filter((bill) => !hasEnded(bill))
    const cardPayments = await paymentsDue(ctx.db, await listAccounts(ctx.db, false), day)
    const monthly = (kind?: 'bill' | 'subscription') =>
      bills.filter((b) => !kind || b.kind === kind).reduce((sum, b) => sum + b.monthlyCents, 0)
    return {
      bills,
      ended: every.filter(hasEnded),
      monthlyCents: monthly(),
      subscriptionsMonthlyCents: monthly('subscription'),
      cardPayments,
    }
  },
})

export const getBillDaysAction = defineAction({
  name: 'get_bill_days',
  title: 'Get bills paid on another day',
  description:
    'Bills whose latest payments (four or more, all about the same day) came on another day than they are due in list_bills: billId, and daysOff, how many days from the due date they are usually paid, below 0 for before it. The due date may be wrong here, which puts the money in the wrong paycheck, or the owner simply pays early. Above 0, look for late fees. Ask what the statement says before changing the date with update_bill. A bill that is not listed is paid about when it is due, or has too few payments to tell.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => readBillDays(ctx.db, await today(ctx)),
})

export const billOfTransactionAction = defineAction({
  name: 'bill_of_transaction',
  title: "A transaction's bill",
  description: 'The bill a transaction pays (id and name), or null.',
  input: z.object({ id: z.uuid() }),
  scope: 'read',
  surface: 'app',
  run: async (ctx, { id }) => billOfTransaction(ctx.db, id),
})

export const createBillAction = defineAction({
  name: 'create_bill',
  title: 'Add a bill',
  description: `Track a bill or subscription. ${BILLS_EXPLAINED}`,
  input: billInputSchema,
  scope: 'write',
  surface: 'all',
  run: async (ctx, input) =>
    createBill(ctx.db, input, await today(ctx), { byAssistant: ctx.agent }),
})

export const updateBillAction = defineAction({
  name: 'update_bill',
  title: 'Update a bill',
  description: `Change a bill. Only the fields given change. ${BILLS_EXPLAINED}`,
  input: billPatchSchema.extend({ id: z.uuid() }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { id, ...patch }) =>
    updateBill(
      ctx.db,
      id,
      patch,
      { today: await today(ctx), now: ctx.now() },
      { byAssistant: ctx.agent },
    ),
})

export const markBillPaidAction = defineAction({
  name: 'mark_bill_paid',
  title: 'Mark a bill paid',
  description: `Record that the owner paid a bill Leeway found no payment for, such as one with no matchPattern or one paid another way. paidOn is the day it was paid, today when left out, and cannot be in the future; it counts as the latest payment, at the bill's usual amount, unless a matched payment is newer. Only mark a bill paid when the owner says they paid it. ${BILLS_EXPLAINED}`,
  input: z.object({ id: z.uuid(), paidOn: isoDateSchema.optional() }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { id, paidOn }) => {
    const day = await today(ctx)
    await markBillPaid(ctx.db, id, paidOn ?? day, day)
    return getBill(ctx.db, id, day)
  },
})

export const deleteBillAction = defineAction({
  name: 'delete_bill',
  title: 'Delete a bill',
  description:
    'Stop tracking a bill. Its transactions are not touched. Pass cancelled true only when the owner says they cancelled it: Leeway then warns them (list_alerts, charged_again) if it charges after all, and watching says whether it can, which takes past payments it knew by name. Leeway cancels nothing itself.',
  input: z.object({ id: z.uuid(), cancelled: z.boolean().default(false) }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { id, cancelled }) => {
    if (cancelled) return { deleted: id, watching: await cancelBill(ctx.db, id, await today(ctx)) }
    await deleteBill(ctx.db, id)
    return { deleted: id, watching: false }
  },
})

export const findRecurringAction = defineAction({
  name: 'find_recurring',
  title: 'Find recurring charges',
  description:
    'Charges and deposits that repeat on a schedule in the last 400 days of transactions, still active, that are not tracked as a bill yet and were not dismissed. direction "out" is money spent (subscriptions, bills), "in" is money received (paychecks). Each has a cadence, typical amount in cents, whether the amount varies, the next expected date and a suggested kind. To track one as a bill, call track_recurring with its key; to stop suggesting it, call dismiss_recurring.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => untrackedRecurring(ctx.db, await today(ctx), { forAssistant: ctx.agent }),
})

export const dismissRecurringAction = defineAction({
  name: 'dismiss_recurring',
  title: 'Dismiss a recurring charge',
  description:
    'Stop suggesting a recurring charge from find_recurring, by the key it gave. It can still be added as a bill by hand. Pass cancelled true only when the owner says they cancelled it: Leeway then warns them (list_alerts, charged_again) if it charges again.',
  input: z.object({
    key: z.string().trim().min(1).max(200),
    cancelled: z.boolean().default(false),
  }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { key, cancelled }) => {
    const asked = { forAssistant: ctx.agent, cancelled }
    await dismissRecurring(ctx.db, key, await today(ctx), asked)
    return { dismissed: key }
  },
})

export const trackRecurringAction = defineAction({
  name: 'track_recurring',
  title: 'Track a recurring charge as a bill or subscription',
  description: `Track a recurring charge from find_recurring as a bill or a subscription in one step, by the key it gave: it takes its name, typical amount, cadence, next date as the first due date, category and account. kind is "bill" or "subscription"; leave it out to use the suggested kind find_recurring gave. Change it afterwards with update_bill, or undo it with delete_bill. Only money going out can be tracked. ${BILLS_EXPLAINED}`,
  input: z.object({
    key: z.string().trim().min(1).max(200),
    kind: z.enum(['bill', 'subscription']).optional(),
  }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { key, kind }) =>
    trackRecurring(ctx.db, key, await today(ctx), { forAssistant: ctx.agent, kind }),
})
