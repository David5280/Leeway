// Plain words for the card plans (get_money_plan on the server), kept apart
// from the pages so they can be tested alone: what each plan does, how it
// plays out, and whether paying each statement in full fits this paycheck.
// The plans' stored names (fastest, statement, minimums) stay as they were;
// only the words the owner reads changed.

import type { Output } from '../../../api/client'
import { monthYear } from '../../../lib/format'
import { durationText } from '../text'

export type MoneyPlan = NonNullable<Output<'get_money_plan'>>
export type PlanOption = MoneyPlan['options'][number]
export type CardPlan = PlanOption['cardPlan']
export type PayoffOrder = MoneyPlan['choice']['payoffOrder']

type Money = (cents: number) => string

/** Each card plan's name and what it does, in the order the page shows them. */
export const PLAN_WORDS: Record<CardPlan, { label: string; about: string }> = {
  fastest: {
    label: 'Cards and a safety fund',
    about:
      'Until your safety fund is full, what is spare is shared between it and your cards. Then every spare dollar goes to cards.',
  },
  statement: {
    label: 'All in on cards',
    about:
      'Every statement is paid in full first, so no new interest builds up. Anything past that goes as Cards and a safety fund does.',
  },
  minimums: {
    label: 'Minimums only',
    about: 'Cards get only their minimums. The rest goes to your safety fund and saving.',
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

/** The amber line under All in on cards when this paycheck cannot cover the statements. */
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

/** The safety fund's share as the slider says it: "50% to your safety fund, 50% to cards". */
export const shareWords = (percent: number): string =>
  `${percent}% to your safety fund, ${100 - percent}% to cards`

/** What every outlook takes as given, said once beside the figures it shapes. */
export const OUTLOOK_NOTE =
  'Dates assume your pay, bills and budgets stay as they are, and that new card charges are paid off each month.'

/** One plan's option by its name: the server always sends all three. */
export const optionOf = (plan: MoneyPlan, cardPlan: CardPlan): PlanOption =>
  plan.options.find((option) => option.cardPlan === cardPlan)!

/** The plan that saves the most interest against Minimums only; Minimums only when none saves any. */
export const bestSaver = (plan: MoneyPlan): PlanOption =>
  plan.options.reduce(
    (top, one) => (one.outlook.interestSavedCents > top.outlook.interestSavedCents ? one : top),
    optionOf(plan, 'minimums'),
  )

/**
 * The line under the chosen plan's date: how long and what it costs, then
 * what that saves against Minimums only, or, with Minimums only chosen, what
 * the best other plan would save.
 */
export function leadWords(plan: MoneyPlan, option: PlanOption, money: Money): string {
  if (option.outlook.months === 0) return 'No card is carrying a balance worth paying down early.'
  const cost = outlookWords(option, money)
  if (option.cardPlan === 'minimums') {
    const best = bestSaver(plan)
    const saved = best.outlook.interestSavedCents
    if (saved === 0) return `${cost}.`
    return `${cost}. ${PLAN_WORDS[best.cardPlan].label} would save ${money(saved)} of that interest.`
  }
  const saved = option.outlook.interestSavedCents
  if (saved === 0) return `${cost}, the same interest as Minimums only.`
  return `${cost}. That is ${money(saved)} less interest than Minimums only.`
}

type Debt = PlanOption['outlook']['debts'][number]

/** When one card is clear: "Clear May 2027", or that these payments never get there. */
export const clearWords = (debt: Debt, locale: string): string =>
  debt.paidOffDate ? `Clear ${monthYear(debt.paidOffDate, locale)}` : 'Not clear in 50 years'

/** One card's row of the timeline: its months under the chosen plan and under Minimums only. */
export interface TimelineRow {
  debt: Debt
  /** Months under Minimums only, null when that never clears it. */
  minimumMonths: number | null
  /** How much sooner the chosen plan clears it, in months; 0 when it is not sooner. */
  soonerMonths: number
}

/**
 * Each card under the chosen plan beside its Minimums only months, and the
 * scale both bars are drawn against: the longest finite time, at least one
 * month. A card never cleared fills its bar.
 */
export function cardTimeline(
  option: PlanOption,
  minimums: PlanOption,
): { rows: TimelineRow[]; scale: number } {
  const slow = new Map(minimums.outlook.debts.map((debt) => [debt.id, debt.months]))
  const rows = option.outlook.debts.map((debt) => {
    const minimumMonths = slow.get(debt.id) ?? null
    const sooner = debt.months === null ? 0 : (minimumMonths ?? debt.months) - debt.months
    return { debt, minimumMonths, soonerMonths: Math.max(0, sooner) }
  })
  const finite = rows
    .flatMap((row) => [row.debt.months, row.minimumMonths])
    .filter((months): months is number => months !== null)
  return { rows, scale: Math.max(1, ...finite) }
}

/** A bar's width for a number of months against the scale; never cleared fills it. */
export const monthsShare = (months: number | null, scale: number): number =>
  months === null ? 1 : Math.min(1, months / scale)
