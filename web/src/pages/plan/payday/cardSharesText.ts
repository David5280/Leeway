// Plain words and widths for why each card gets its amount (CardShares.tsx).
// The amounts and each card's reason are the server's (playbook/cardShares.ts);
// here they are only set beside each other. Pure, so each is tested alone.

import type { Playbook } from '../../../api/client'
import { jobTotals, JOB_WORDS, moneyToPlan, type Job, type TrackedSplit } from './splitText'

export type CardShare = Playbook['cards'][number]

type Money = (cents: number) => string
type DateWords = (date: string) => string

/** One step from the money to plan down to what is left for the cards. */
export interface TakenStep {
  job: Job
  label: string
  cents: number
  /** Where its bar starts and how wide it is, as percents of the money to plan. */
  startPercent: number
  widthPercent: number
}

/** A part of a whole as a percent, never outside 0 to 100. */
const percentOf = (part: number, whole: number): number =>
  whole <= 0 ? 0 : Math.min(100, Math.max(0, (part / whole) * 100))

/** What the paycheck plan gives the cards in all. */
export const toCardsCents = (split: TrackedSplit): number =>
  jobTotals(split).find((total) => total.job === 'debt')?.cents ?? 0

/** How wide the cards' own bar is, on the same scale as the steps. */
export const cardsPercent = (split: TrackedSplit): number =>
  percentOf(toCardsCents(split), moneyToPlan(split))

/** Every other job's share, each bar starting where the money left after it ends. */
export function takenBefore(split: TrackedSplit): TakenStep[] {
  const whole = moneyToPlan(split)
  let left = whole
  return jobTotals(split)
    .filter((total) => total.job !== 'debt')
    .map(({ job, cents }) => {
      left -= cents
      const startPercent = percentOf(left, whole)
      const widthPercent = Math.min(100 - startPercent, percentOf(cents, whole))
      return { job, label: JOB_WORDS[job], cents, startPercent, widthPercent }
    })
}

/** How much of what a card owed is paid, for its bar. */
export const paidPercent = ({ amountCents, owedCents }: CardShare): number =>
  percentOf(amountCents, owedCents)

/**
 * What the payment covers, of what the card owed when it was planned, as a
 * newer statement may have come since; or what one paid nothing owes.
 * Null when it owes nothing.
 */
export function coversWords(card: CardShare, exact: Money, date: DateWords): string | null {
  const { amountCents, owedCents, leftCents, dueDate } = card
  if (owedCents === 0) return null
  const kind = card.onStatement ? 'statement' : 'balance'
  if (amountCents === 0) {
    return `Its ${kind} is ${exact(owedCents)}${dueDate ? `, due ${date(dueDate)}` : ''}.`
  }
  const owed = `${exact(owedCents)} ${kind} it had when this was planned`
  if (leftCents === 0) return `All of the ${owed}.`
  return `${exact(amountCents)} of the ${owed}, so ${exact(leftCents)} stays on it.`
}

/** What the payment saves a month in interest; null when that rounds to nothing. */
export function savesWords({ interestSavedCents }: CardShare, money: Money): string | null {
  if (interestSavedCents < 50) return null
  return `Saves about ${money(interestSavedCents)} a month in interest.`
}

/** Why one card comes before another, by the owner's own choices; null with one card, which has no order. */
export function orderWords(
  { cardPlan, payoffOrder }: Pick<TrackedSplit, 'cardPlan' | 'payoffOrder'>,
  cards: number,
): string | null {
  if (cards < 2) return null
  if (cardPlan === 'minimums') return 'Your plan pays each card only its minimum.'
  const next = payoffOrder === 'rate' ? 'highest rate' : 'smallest balance'
  if (cardPlan === 'statement') {
    return `Statements you can pay off whole go first, even at a lower rate, because that stops their interest. The rest goes to your ${next}.`
  }
  return payoffOrder === 'rate'
    ? 'Extra goes to your highest rate first, because that saves the most interest.'
    : 'Extra goes to your smallest balance first, so a card is cleared sooner.'
}
