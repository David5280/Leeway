// Changes Chat may offer: a short list of everyday edits (a category's
// budget, a transaction's category or tags, a rule, a bill, a goal, a pension, a 0% payment plan), each
// offered rather than made. When the model calls one, its input is checked
// and kept with plain lines saying what it does (changeLines.ts), and the
// owner makes it with a tap under the answer, or leaves it. Nothing here
// deletes, moves money or touches settings, and the model never changes
// anything itself.

import { z } from 'zod'
import type { AnyAction } from '../actions/action.js'
import {
  createBillAction,
  markBillPaidAction,
  trackRecurringAction,
  updateBillAction,
} from '../actions/bills.js'
import { updateCategoryAction } from '../actions/categories.js'
import { addToGoalAction, createGoalAction, updateGoalAction } from '../actions/goals.js'
import { addPaymentPlanAction } from '../actions/paymentPlans.js'
import { createPensionAction, updatePensionAction } from '../actions/retirement.js'
import { createRuleAction } from '../actions/rules.js'
import {
  categorizeTransactionsAction,
  splitTransactionAction,
  updateTransactionAction,
} from '../actions/transactions.js'
import { tagTransactionAction } from '../actions/tags.js'
import type { AiTool, AiToolCall, AiToolResult } from '../ai/provider.js'
import type { AppContext } from '../context.js'
import { insertChange } from '../domain/chat/changeStore.js'
import { getSettings } from '../domain/settings.js'
import { AppError } from '../errors.js'
import { formatCents } from '../lib/money.js'
import { changeLines } from './changeLines.js'

/** The edits Chat may offer, in a fixed order so the cached tools never change. */
export const CHANGE_ACTIONS: readonly AnyAction[] = [
  updateCategoryAction,
  updateTransactionAction,
  splitTransactionAction,
  tagTransactionAction,
  categorizeTransactionsAction,
  createRuleAction,
  createBillAction,
  updateBillAction,
  markBillPaidAction,
  trackRecurringAction,
  createGoalAction,
  updateGoalAction,
  addToGoalAction,
  createPensionAction,
  updatePensionAction,
  addPaymentPlanAction,
]

/** The most changes one answer may offer, so the owner is never handed a long list to tap through. */
export const MAX_OFFERS = 3

const BY_NAME = new Map(CHANGE_ACTIONS.map((action) => [action.name, action]))

/** Whether a tool the model called is a change to offer rather than a read. */
export const isChangeTool = (name: string): boolean => BY_NAME.has(name)

/** The action a change runs, or undefined for one Chat may not offer. */
export const changeAction = (name: string): AnyAction | undefined => BY_NAME.get(name)

/** Said ahead of each change tool's own description, so the model knows it only offers. */
const OFFER_NOTE =
  'Offers this change to the owner, who makes it with a tap under your answer; nothing changes until they do. Offer it only when they asked for it or agreed to it.'

/** The change tools as the model reads them. */
export function changeTools(): AiTool[] {
  return CHANGE_ACTIONS.map((action) => ({
    name: action.name,
    description: `${OFFER_NOTE} ${action.description}`,
    inputSchema: z.toJSONSchema(action.input, { io: 'input' }) as Record<string, unknown>,
  }))
}

/** The fields the model gave that the action takes, so every line shown is one that runs. */
function givenFields(raw: unknown, parsed: unknown): Record<string, unknown> {
  const given = (raw ?? {}) as Record<string, unknown>
  const taken = parsed as Record<string, unknown>
  return Object.fromEntries(Object.entries(given).filter(([key]) => key in taken))
}

/**
 * Keeps a change the model asked for, to be offered under the answer, and
 * tells the model it is offered, not made. `offered` holds this answer's
 * changes so far; a bad input or one too many goes back as the tool's error.
 */
export async function offerChange(
  ctx: AppContext,
  call: AiToolCall,
  offered: string[],
): Promise<AiToolResult> {
  const failed = (content: string) => ({ id: call.id, content, isError: true })
  const action = changeAction(call.name)!
  if (offered.length >= MAX_OFFERS) {
    return failed(`Offer at most ${MAX_OFFERS} changes in one answer.`)
  }
  const parsed = action.input.safeParse(call.input ?? {})
  if (!parsed.success) {
    return failed(parsed.error.issues.map((issue) => issue.message).join('; '))
  }
  const input = givenFields(call.input, parsed.data)
  const { currency, locale } = await getSettings(ctx.db)
  try {
    const lines = await changeLines(ctx.db, action.name, input, (cents) =>
      formatCents(cents, currency, locale),
    )
    offered.push(
      await insertChange(
        ctx.db,
        { action: action.name, input, title: action.title, lines },
        ctx.now(),
      ),
    )
  } catch (error) {
    if (error instanceof AppError) return failed(error.message)
    throw error
  }
  return {
    id: call.id,
    content: `Offered to the owner as "${action.title}". Nothing has changed yet. Say in a sentence what it will do; they make it with a tap under your answer.`,
    isError: false,
  }
}
