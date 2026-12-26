// The owner's money plan (settings.savingsPlan): how savings are judged and
// how every paycheck is shared out. The paycheck split, safe to spend, the
// check-in, the debt planner and the AI all follow it, so changing one choice
// here changes every number that depends on it.

import { z } from 'zod'
import { isoDateSchema } from '../../lib/schemas.js'
import { MAX_MONTHLY_CENTS } from '../retirement/assumptions.js'
import { DEFAULT_EMERGENCY_MONTHS } from './emergency.js'

/** The starter cushion the split card plan fills first, unless the owner sets another. */
export const DEFAULT_STARTER_CUSHION_CENTS = 100_000

/** While the starter cushion fills, the share of what is left that goes to it; the rest to cards. */
export const DEFAULT_CUSHION_SHARE_PERCENT = 50

export const savingsPlanFields = {
  /** Months of essential spending the emergency fund should cover. */
  emergencyFundMonths: z
    .number()
    .int('Use a whole number of months')
    .min(1, 'Aim for at least one month')
    .max(24, 'Use 24 months or fewer'),
  /**
   * Spending categories that count as essential, as the owner picked them.
   * Null (and an empty list) has Leeway find them from each category's bank
   * codes and name (essentials.ts), counting every spending category when none
   * read as essential: no essentials at all would make any savings balance
   * look like endless cover. Before the emergency fund, null counted every
   * spending category; existing installs move to the found ones, which the
   * owner sees and can change from the fund's card.
   */
  essentialCategoryIds: z
    .array(z.uuid())
    .max(200)
    .nullable()
    .transform((ids) => (ids?.length ? ids : null)),
  /** Percent of pay to aim to save. Null sets no target. */
  savingsRateTargetPercent: z
    .number()
    .int('Use a whole percent')
    .min(1, 'Aim for at least 1%')
    .max(90, 'Use 90% or less')
    .nullable(),
  /**
   * What the owner puts toward goals each month, which fills them in their
   * order (goalOrder.ts). Null uses the pace Leeway sees going into them.
   */
  goalsMonthlyCents: z
    .number()
    .int('Use whole cents')
    .min(0, 'An amount cannot be negative')
    .max(MAX_MONTHLY_CENTS, 'Use $100,000 a month or less')
    .nullable(),
  /**
   * How the paycheck plan pays credit cards beyond their minimums
   * (playbook/splitCards.ts): split what is spare with a starter cushion
   * until it is full, pay each statement balance, or only the minimums.
   * Stored as fastest before it was named for what it does (053_split_card_plan.sql).
   */
  cardPlan: z.enum(['split', 'statement', 'minimums']),
  /** Which debt extra money goes to first: the highest rate (least interest) or the smallest balance. */
  payoffOrder: z.enum(['rate', 'balance']),
  /** The cushion filled before every spare dollar goes to cards; 0 skips it. */
  starterCushionCents: z
    .number()
    .int('Use whole cents')
    .min(0, 'An amount cannot be negative')
    .max(MAX_MONTHLY_CENTS, 'Use $100,000 or less'),
  /** While the cushion fills, the percent of what is left that goes to it rather than to cards. */
  cushionSharePercent: z
    .number()
    .int('Use a whole percent')
    .min(0, 'Use 0% or more')
    .max(100, 'Use 100% or less'),
  /**
   * The month the owner wants every card paid off by (debtFreeBy.ts): each
   * paycheck holds what the cards need for it before fun money. Null sets none.
   */
  debtFreeBy: isoDateSchema.nullable(),
}

export const savingsPlanSchema = z.object({
  emergencyFundMonths: savingsPlanFields.emergencyFundMonths.default(DEFAULT_EMERGENCY_MONTHS),
  essentialCategoryIds: savingsPlanFields.essentialCategoryIds.default(null),
  // No target until the owner sets one: the rate counts only what the bank
  // shows, so a default would call a pension member short of a goal they
  // may well meet through payroll.
  savingsRateTargetPercent: savingsPlanFields.savingsRateTargetPercent.default(null),
  goalsMonthlyCents: savingsPlanFields.goalsMonthlyCents.default(null),
  cardPlan: savingsPlanFields.cardPlan.default('split'),
  payoffOrder: savingsPlanFields.payoffOrder.default('rate'),
  starterCushionCents: savingsPlanFields.starterCushionCents.default(DEFAULT_STARTER_CUSHION_CENTS),
  cushionSharePercent: savingsPlanFields.cushionSharePercent.default(DEFAULT_CUSHION_SHARE_PERCENT),
  debtFreeBy: savingsPlanFields.debtFreeBy.default(null),
})

export type SavingsPlan = z.infer<typeof savingsPlanSchema>

/** How the paycheck plan pays cards beyond their minimums (playbook/splitCards.ts). */
export type CardPlan = SavingsPlan['cardPlan']

/** Every card plan, in the order they are compared: the least paid to the cards first. */
export const CARD_PLANS = ['minimums', 'statement', 'split'] as const satisfies readonly CardPlan[]

/** Which debt extra money goes to first. */
export type PayoffOrder = SavingsPlan['payoffOrder']

/**
 * The choices a paycheck split is worked out by. A kept split made by other
 * choices than the owner's now is planned again (playbook/keptPlans.ts).
 */
export type PlanChoice = Pick<
  SavingsPlan,
  'cardPlan' | 'payoffOrder' | 'starterCushionCents' | 'cushionSharePercent' | 'debtFreeBy'
>

/** The plan choices, each of which shapes the paycheck split. */
export const PLAN_CHOICES = [
  'cardPlan',
  'payoffOrder',
  'starterCushionCents',
  'cushionSharePercent',
  'debtFreeBy',
] as const satisfies readonly (keyof PlanChoice)[]

/** Whether a savings plan change touches any plan choice, so the pay period is planned again. */
export const choosesPlan = (patch: Partial<SavingsPlan> | undefined): boolean =>
  patch !== undefined && PLAN_CHOICES.some((key) => patch[key] !== undefined)

/** The plan choices out of the owner's savings plan. */
export const planChoice = (plan: SavingsPlan): PlanChoice => ({
  cardPlan: plan.cardPlan,
  payoffOrder: plan.payoffOrder,
  starterCushionCents: plan.starterCushionCents,
  cushionSharePercent: plan.cushionSharePercent,
  debtFreeBy: plan.debtFreeBy,
})
