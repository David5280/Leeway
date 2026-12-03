// Plain words for the money plan page (get_money_plan on the server), kept
// apart from the page so they can be tested alone: what each card plan does,
// how it plays out, and whether paying in full is within reach this paycheck.

import type { Output } from '../../../api/client'
import { monthYear } from '../../../lib/format'
import { durationText } from '../../plan/text'

export type MoneyPlan = NonNullable<Output<'get_money_plan'>>
export type PlanOption = MoneyPlan['options'][number]
export type CardPlan = PlanOption['cardPlan']
export type PayoffOrder = MoneyPlan['choice']['payoffOrder']

type Money = (cents: number) => string

/** Each card plan's name and what it does, in the order the page shows them. */
export const PLAN_WORDS: Record<CardPlan, { label: string; about: string }> = {
  fastest: {
    label: 'Fastest',
    about: 'Every spare dollar goes to your cards, after your starter cushion gets its share.',
  },
  statement: {
    label: 'Pay in full',
    about: 'Each statement is paid in full, so no new interest builds up.',
  },
  minimums: {
    label: 'Minimums',
    about: 'Only the minimums. The rest of each paycheck goes to savings.',
  },
}

/** The plans in the order the page shows them: the one Leeway suggests first. */
export const PLAN_ORDER: readonly CardPlan[] = ['fastest', 'statement', 'minimums']

export const PAYOFF_ORDERS: readonly { value: PayoffOrder; label: string; about: string }[] = [
  {
    value: 'rate',
    label: 'Highest rate',
    about: 'Extra goes to the card with the highest rate first, which costs the least interest.',
  },
  {
    value: 'balance',
    label: 'Smallest balance',
    about: 'Extra goes to the smallest balance first, so a card is cleared sooner.',
  },
]

/** The month every card is paid off, or that the plan never gets there. */
export function debtFreeWords(option: PlanOption, locale: string): string {
  const { debtFreeDate, months } = option.outlook
  if (months === 0) return 'No card debt'
  return debtFreeDate ? monthYear(debtFreeDate, locale) : 'Not in 50 years'
}

/** How long it takes and what it costs: "1 year 4 months, $310 interest". */
export function outlookWords(option: PlanOption, money: Money): string {
  const { months, totalInterestCents } = option.outlook
  return `${durationText(months)}, ${money(totalInterestCents)} interest`
}

/**
 * Whether paying each statement in full is out of reach from this paycheck:
 * the plan sends the cards less than their statements add up to.
 */
export const fullPayShort = (plan: MoneyPlan, option: PlanOption): boolean =>
  option.cardPlan === 'statement' && option.toCardsCents < plan.statementsCents

/** The amber line under Pay in full when this paycheck cannot cover the statements. */
export function fullPayNote(plan: MoneyPlan, option: PlanOption, money: Money): string {
  return `Your statements come to ${money(plan.statementsCents)}, and this paycheck can put ${money(option.toCardsCents)} toward them. The rest would carry interest.`
}

/**
 * How long each plan takes against the slowest, 0 to 1, for the bars that
 * set the plans side by side. A plan that never finishes fills its bar.
 */
export function timeShares(options: readonly PlanOption[]): Map<CardPlan, number> {
  const months = options.map((option) => option.outlook.months)
  const finite = months.filter((m): m is number => m !== null)
  const longest = Math.max(1, ...finite)
  return new Map(
    options.map((option) => {
      const { months: m } = option.outlook
      return [option.cardPlan, m === null ? 1 : m / longest]
    }),
  )
}

/** The cushion's share as the slider says it: "50% to your cushion, 50% to cards". */
export const shareWords = (percent: number): string =>
  `${percent}% to your cushion, ${100 - percent}% to cards`
