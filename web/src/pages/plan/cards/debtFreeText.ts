// Plain words for the debt free date (savingsPlan.debtFreeBy on the server,
// savings/debtFreeBy.ts): the months to pick from and how the plan stands for
// the one picked. Pure, so they can be tested alone.

import { addMonths } from '../../../../../server/src/lib/dates'
import { monthYear } from '../../../lib/format'
import type { MoneyPlan } from './planText'

type Money = (cents: number) => string

/** How the owner's plan stands for their date, as get_money_plan gives it. */
export type DebtFreeGoal = NonNullable<MoneyPlan['debtFreeGoal']>

/** How many months ahead the picker offers: five years. */
export const MONTHS_AHEAD = 60

/** The months to pick from, each as its first day: next month, then each one after, five years ahead. */
export function monthChoices(today: string, locale: string): { value: string; label: string }[] {
  return Array.from({ length: MONTHS_AHEAD }, (_, index) => {
    const value = `${addMonths(today, index + 1).slice(0, 7)}-01`
    return { value, label: monthYear(value, locale) }
  })
}

/**
 * How the plan stands for the date in one line: "On track for Jun 2027,
 * with $380 a paycheck less fun money." or that pay as it is does not get there.
 */
export function goalWords(goal: DebtFreeGoal, locale: string, money: Money): string {
  const month = monthYear(goal.by, locale)
  const fun =
    goal.fromFunCents > 0 ? `, with ${money(goal.fromFunCents)} a paycheck less fun money` : ''
  if (goal.onTrack) return `On track for ${month}${fun}.`
  return `Not on track for ${month} with your pay as it is${fun}.`
}
