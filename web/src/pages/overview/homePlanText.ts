// Plain words for the paycheck plan on Home (HomePlan.tsx), kept apart so
// they can be tested alone. Home says each step in one short line; the long
// reasons stay on Plan, where the whole split is. Every figure comes from the
// payday playbook's split or the money plan, so Home and Plan never disagree.

import type { Playbook } from '../../api/client'
import {
  isStep,
  progressWords,
  withBillsAsOne,
  type TrackedLine,
  type TrackedSplit,
} from '../plan/payday/splitText'
import {
  debtFreeWords,
  optionOf,
  timeShares,
  type CardPlan,
  type MoneyPlan,
  type PlanOption,
} from '../plan/cards/planText'
import { monthYear } from '../../lib/format'
import type { MoneyText } from '../../lib/money'

type Money = (cents: number) => string
type Dates = (iso: string) => string

/** Whether Home draws the plan: once there is pay and a split for this paycheck. */
export const showsPlan = (playbook: Pick<Playbook, 'split' | 'plan'>): boolean =>
  playbook.split !== null && playbook.plan.paycheckCents !== null

/** The steps to take before payday: bills as one, each card, then saving. Limits are not steps. */
export const homeSteps = (split: TrackedSplit): TrackedLine[] =>
  withBillsAsOne(split).lines.filter(isStep)

/** Whether every card this paycheck pays is paid, so the next one is what to look to; false with no card to pay. */
export function cardsDone({ lines }: Pick<TrackedSplit, 'lines'>): boolean {
  const cards = lines.filter((line) => line.kind === 'debt' && line.amountCents > 0)
  return cards.length > 0 && cards.every((line) => line.done)
}

/**
 * A step's one line: a card's minimum and extra and what the extra saves a
 * month, or the server's own short reason for anything else.
 */
export function stepWords(line: TrackedLine, { money, exact }: MoneyText): string {
  if (line.kind !== 'debt') return line.reason
  const extra = line.amountCents - line.minimumCents
  const parts: string[] = []
  if (line.minimumCents > 0 && extra > 0) {
    parts.push(`${exact(line.minimumCents)} minimum plus ${exact(extra)} extra`)
  }
  if (line.interestSavedCents > 0) {
    parts.push(`saves about ${money(line.interestSavedCents)} a month in interest`)
  }
  if (parts.length === 0) return line.reason
  const words = parts.join(', ')
  return `${words[0]!.toUpperCase()}${words.slice(1)}.`
}

/**
 * Where a step stands, beside its amount: done or paid, how much has gone
 * toward it, or when it is due ("By Sat, Dec 20", or "Was due Fri, Dec 5"
 * once that day has passed).
 */
export function stepState(line: TrackedLine, today: string, text: MoneyText, date: Dates): string {
  if (line.done || line.doneCents > 0 || !line.dueDate) return progressWords(line, text, 1)
  return line.dueDate < today ? `Was due ${date(line.dueDate)}` : `By ${date(line.dueDate)}`
}

/** The month a plan clears every card, "Jul 2027", or that it never gets there. */
const freeMonth = (option: PlanOption, locale: string): string =>
  option.outlook.debtFreeDate ? monthYear(option.outlook.debtFreeDate, locale) : 'Not in 50 years'

/** One plan beside the others, for the bars that set it against paying only the minimums. */
export interface PlanBar {
  cardPlan: CardPlan
  label: string
  /** How long it takes against the slowest, 0 to 1. */
  share: number
  debtFree: string
  interestCents: number
}

/**
 * The chosen plan and paying only the minimums, as two bars; just the one
 * when the minimums are the plan.
 */
export function planBars(plan: MoneyPlan, chosen: CardPlan, locale: string): PlanBar[] {
  const shares = timeShares(plan.options)
  const picks: { cardPlan: CardPlan; label: string }[] = [{ cardPlan: chosen, label: 'Your plan' }]
  if (chosen !== 'minimums') picks.push({ cardPlan: 'minimums', label: 'Minimums only' })
  return picks.map(({ cardPlan, label }) => {
    const option = optionOf(plan, cardPlan)
    return {
      cardPlan,
      label,
      share: shares.get(cardPlan)!,
      debtFree: freeMonth(option, locale),
      interestCents: option.outlook.totalInterestCents,
    }
  })
}

/**
 * What the chosen plan gets the owner over paying only the minimums, in one
 * line: "Cards paid off Jul 2027, and $1,260 less interest than paying minimums."
 */
export function gainWords(option: PlanOption, locale: string, money: Money): string {
  const free = debtFreeWords(option, locale)
  const saved = option.outlook.interestSavedCents
  if (option.cardPlan === 'minimums' || saved === 0) return `${free}.`
  return `${free}, and ${money(saved)} less interest than paying minimums.`
}
