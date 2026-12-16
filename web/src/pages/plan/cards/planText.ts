// Plain words for the card plans (get_money_plan on the server), kept apart
// from the pages so they can be tested alone: what each plan does, how it
// plays out, and whether paying each statement in full fits this paycheck.
// The plans' stored names (split, statement, minimums) stay as they were;
// only the words the owner reads changed: no plan name needs explaining.

import type { Output } from '../../../api/client'
import { CARD_PLAN_NAMES } from '../../../../../server/src/domain/savings/planNames'
import { monthYear } from '../../../lib/format'

export type MoneyPlan = NonNullable<Output<'get_money_plan'>>
export type PlanOption = MoneyPlan['options'][number]
export type CardPlan = PlanOption['cardPlan']
export type PayoffOrder = MoneyPlan['choice']['payoffOrder']

type Money = (cents: number) => string

/**
 * Each card plan's name and what it does, in plain words. The split plan's
 * words depend on the owner's own starter fund and share, so they are worked
 * out from the plan's choice.
 */
export function planWords(
  cardPlan: CardPlan,
  choice: Pick<MoneyPlan['choice'], 'starterCushionCents' | 'cushionSharePercent'>,
  money: Money,
): { label: string; about: string } {
  switch (cardPlan) {
    case 'statement':
      return { label: PLAN_NAMES.statement, about: 'Each paycheck pays the card bills first.' }
    case 'minimums':
      return { label: PLAN_NAMES.minimums, about: 'Only what each card requires.' }
    default:
      return {
        label: PLAN_NAMES.split,
        about:
          choice.starterCushionCents > 0
            ? `Until your ${money(choice.starterCushionCents)} safety fund is full, ${choice.cushionSharePercent}% of spare money goes to it.`
            : 'Every spare dollar goes to the cards.',
      }
  }
}

/** Each card plan's name as the owner reads it everywhere, the assistant included. */
export const PLAN_NAMES: Record<CardPlan, string> = CARD_PLAN_NAMES

/** The plans in the order the page shows them: the one Leeway suggests first. */
export const PLAN_ORDER: readonly CardPlan[] = ['split', 'statement', 'minimums']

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
  return debtFreeDate ? `Debt free ${monthYear(debtFreeDate, locale)}` : 'Not debt free in 50 years'
}

/** What a plan costs in interest, and what it saves against minimum payments when it saves any. */
export function interestWords(option: PlanOption, money: Money): string {
  const { totalInterestCents, interestSavedCents } = option.outlook
  const cost = `${money(totalInterestCents)} interest in all`
  if (option.cardPlan === 'minimums' || interestSavedCents === 0) return cost
  return `${cost}, ${money(interestSavedCents)} less than minimum payments`
}

/**
 * Whether paying each statement in full is out of reach from this paycheck:
 * the plan sends the cards less than their statements add up to.
 */
export const fullPayShort = (plan: MoneyPlan, option: PlanOption): boolean =>
  option.cardPlan === 'statement' && option.toCardsCents < plan.statementsCents

/**
 * The amber line under Pay statements in full when this paycheck cannot cover
 * the statements. Both are payments, so both are written to the cent (`exact`).
 */
export function fullPayNote(plan: MoneyPlan, option: PlanOption, exact: Money): string {
  return `Your statements come to ${exact(plan.statementsCents)}, and this paycheck can put ${exact(option.toCardsCents)} toward them. The rest would carry interest.`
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
  'Dates assume your pay, bills and budgets stay the same and new charges are paid off each month.'

/** One plan's option by its name: the server always sends all three. */
export const optionOf = (plan: MoneyPlan, cardPlan: CardPlan): PlanOption =>
  plan.options.find((option) => option.cardPlan === cardPlan)!

type Debt = PlanOption['outlook']['debts'][number]

/** The month one card is paid off, "Jun 2027", or that these payments never get there. */
export const paidOffWords = (debt: Debt, locale: string): string =>
  debt.paidOffDate ? monthYear(debt.paidOffDate, locale) : 'Not in 50 years'

/**
 * A bar's width for each card under the plan: its months against the
 * longest, at least one month. A card never paid off fills its bar.
 */
export function payoffShares(option: PlanOption): Map<string, number> {
  const { debts } = option.outlook
  const finite = debts.map((debt) => debt.months).filter((m): m is number => m !== null)
  const longest = Math.max(1, ...finite)
  return new Map(
    debts.map((debt) => [debt.id, debt.months === null ? 1 : Math.min(1, debt.months / longest)]),
  )
}

/** What this paycheck sends: "This paycheck sends $452 to cards and $100 to your safety fund." */
export function paycheckWords(option: PlanOption, money: Money): string {
  const cards = `${money(option.toCardsCents)} to cards`
  if (option.toCushionCents === 0) return `This paycheck sends ${cards}.`
  return `This paycheck sends ${cards} and ${money(option.toCushionCents)} to your safety fund.`
}

/** One card carrying a balance, as get_card_interest gives it. */
export type CostCard = NonNullable<Output<'get_card_interest'>>['cards'][number]

/** Each card's balance as a share of what all the cards owe, 0 to 1, for the lead's bars. */
export function balanceShares(
  cards: readonly Pick<CostCard, 'id' | 'balanceCents'>[],
): Map<string, number> {
  const owed = cards.reduce((sum, card) => sum + card.balanceCents, 0)
  return new Map(cards.map((card) => [card.id, owed > 0 ? card.balanceCents / owed : 0]))
}
