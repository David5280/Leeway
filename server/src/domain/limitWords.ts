// What the one spending limit (spendingLimit.ts) is called in sentences: the
// summary, the weekly email and what the AI is told all use these words.

import type { LimitBy } from './spendingLimit.js'

/** Past the limit: "$45 past your paycheck plan", "$45 over budget". */
export const PAST_LIMIT: Record<LimitBy, string> = {
  plan: 'past your paycheck plan',
  budget: 'over budget',
}

/** What set the limit, for a writer that explains it. */
export const LIMIT_SET_BY: Record<LimitBy, string> = {
  plan: "this paycheck's plan",
  budget: 'the budgets, after goals',
}

/** The period the limit covers, after "this": a paycheck for a plan, or the budget period's own word. */
export const limitPeriodWord = (by: LimitBy | undefined, budgetWord: string): string =>
  by === 'plan' ? 'paycheck' : budgetWord
