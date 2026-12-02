// Plain words for the paycheck split (playbook/split.ts on the server), kept
// apart from the card so they can be tested alone: the job each dollar has,
// how far each step has got since payday, how many steps are done, and how
// each card plan pays the cards.

import type { Playbook } from '../../../api/client'
import { daysBetween } from '../../../lib/dates'

export type TrackedSplit = NonNullable<Playbook['split']>
export type TrackedLine = TrackedSplit['lines'][number]
export type CardPlan = TrackedSplit['cardPlan']

type Money = (cents: number) => string
type Dates = (iso: string) => string

/** The jobs a dollar can have, in the order the split hands them out. */
export const JOBS = ['bills', 'debt', 'essentials', 'fun', 'saving'] as const
export type Job = (typeof JOBS)[number]

/** Which job each kind of line does: every kind of saving is one job. */
export const JOB_OF: Record<TrackedLine['kind'], Job> = {
  bill: 'bills',
  debt: 'debt',
  essentials: 'essentials',
  fun: 'fun',
  set_aside: 'saving',
  emergency_fund: 'saving',
  goal: 'saving',
  savings: 'saving',
}

export const JOB_WORDS: Record<Job, string> = {
  bills: 'Bills',
  debt: 'Cards',
  essentials: 'Essentials',
  fun: 'Fun money',
  saving: 'Saving',
}

/** Each job's share of the paycheck, in order, leaving out jobs with nothing in them. */
export function jobTotals(split: TrackedSplit): { job: Job; cents: number }[] {
  return JOBS.map((job) => ({
    job,
    cents: split.lines
      .filter((line) => JOB_OF[line.kind] === job)
      .reduce((sum, line) => sum + line.amountCents, 0),
  })).filter((total) => total.cents > 0)
}

/** Essentials and fun money are limits to stay under, not steps to take. */
export const isLimit = (line: TrackedLine): boolean =>
  line.kind === 'essentials' || line.kind === 'fun'

/** Whether a line is a step to take; a line that asks for nothing has nothing to do. */
export const isStep = (line: TrackedLine): boolean => !isLimit(line) && line.amountCents > 0

/** How many steps are done, of how many: "2 of 5 done". */
export function stepsDone(split: TrackedSplit): { done: number; of: number } {
  const steps = split.lines.filter(isStep)
  return { done: steps.filter((line) => line.done).length, of: steps.length }
}

/** A card's minimum and extra, and what the extra saves: "$137 minimum plus $485 extra." */
function cardWords(line: TrackedLine, money: Money): string[] {
  const extra = line.amountCents - line.minimumCents
  const words: string[] = []
  if (line.minimumCents > 0 && extra > 0) {
    words.push(`${money(line.minimumCents)} minimum plus ${money(extra)} extra.`)
  }
  if (line.interestSavedCents > 0) {
    words.push(`Saves about ${money(line.interestSavedCents)} a month in interest.`)
  }
  return words
}

/** Why a line has its amount, with a card's breakdown and a due date: "... Due Dec 3." */
export function lineReason(line: TrackedLine, date: Dates, money: Money): string {
  const words = [line.reason]
  if (line.kind === 'debt') words.push(...cardWords(line, money))
  if (line.dueDate) words.push(`Due ${date(line.dueDate)}.`)
  return words.join(' ')
}

/** Whether spending has run past what the split gives it. */
export const isOver = (line: TrackedLine): boolean =>
  isLimit(line) && line.doneCents > line.amountCents

/** Days from today until payday, never less than one, to ration money left over. */
export const daysToPayday = (split: Pick<TrackedSplit, 'nextPayday'>, today: string): number =>
  Math.max(1, daysBetween(today, split.nextPayday))

/** What is left of a limit, and that much a day until payday. */
function leftWords(line: TrackedLine, money: Money, days: number): string {
  const left = line.amountCents - line.doneCents
  return `${money(left)} left, about ${money(Math.floor(left / days))} a day until payday`
}

/**
 * How far a line has got since payday, in words: what is left of a limit and
 * that much a day, a step done, or how much has gone toward it. Empty for a
 * line that asks for nothing.
 */
export function progressWords(line: TrackedLine, money: Money, days: number): string {
  if (isOver(line)) return `${money(line.doneCents - line.amountCents)} past it so far`
  if (isLimit(line)) return leftWords(line, money, days)
  if (line.amountCents === 0) return ''
  if (line.done) return line.kind === 'bill' ? 'Paid' : 'Done'
  if (line.doneCents === 0) return 'Not yet'
  return `${money(line.doneCents)} of ${money(line.amountCents)} so far`
}

/** How full a line's bar is, from 0 to 100; anything toward a line that asks for nothing fills it. */
export function progressPercent(line: TrackedLine): number {
  if (line.amountCents <= 0) return line.doneCents > 0 ? 100 : 0
  return Math.min(100, Math.round((line.doneCents / line.amountCents) * 100))
}

/** How the split comes back to the owner when the musts outrun the paycheck. */
export const shortWords = (cents: number, money: Money): string =>
  `Bills, card minimums and essentials come to ${money(cents)} more than this paycheck, so nothing is left for fun or saving this time.`

/** How the steps get checked off, said once on the card. */
export const CHECKS_OFF =
  'Steps check off on their own as your banks show the payments and transfers.'

/** The card plans, as the switch names them: short words, so all three fit across the smallest phones. */
export const CARD_PLANS: readonly { value: CardPlan; label: string }[] = [
  { value: 'fastest', label: 'Fastest' },
  { value: 'statement', label: 'Pay in full' },
  { value: 'minimums', label: 'Minimums' },
]

/** The starter cushion pay down fastest fills first (STARTER_CUSHION_CENTS on the server). */
const STARTER_CUSHION_CENTS = 100_000

/** What each card plan does, in one line under the switch. */
export function cardPlanWords(plan: CardPlan, money: Money): string {
  switch (plan) {
    case 'fastest':
      return `Until your ${money(STARTER_CUSHION_CENTS)} cushion is full, what's left goes half to it and half to your highest rate card. Then it all goes to cards, highest rate first.`
    case 'statement':
      return 'Each statement balance gets paid first, highest rate first, so no interest is charged. Then the rest goes as pay down fastest does.'
    case 'minimums':
      return 'Cards get only their minimums, and the rest goes to your cushion and saving.'
  }
}
