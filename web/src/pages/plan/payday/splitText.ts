// Plain words for the paycheck split (playbook/split.ts on the server), kept
// apart from the card so they can be tested alone: the job each dollar has,
// how far each step has got since payday, and how many steps are done.

import type { Playbook } from '../../../api/client'

export type TrackedSplit = NonNullable<Playbook['split']>
export type TrackedLine = TrackedSplit['lines'][number]

type Money = (cents: number) => string
type Dates = (iso: string) => string

/** The four jobs a dollar can have, in the order the split hands them out. */
export const JOBS = ['bills', 'debt', 'everyday', 'saving'] as const
export type Job = (typeof JOBS)[number]

/** Which job each kind of line does: every kind of saving is one job. */
export const JOB_OF: Record<TrackedLine['kind'], Job> = {
  bill: 'bills',
  debt: 'debt',
  everyday: 'everyday',
  set_aside: 'saving',
  emergency_fund: 'saving',
  goal: 'saving',
  savings: 'saving',
}

export const JOB_WORDS: Record<Job, string> = {
  bills: 'Bills',
  debt: 'Cards and loans',
  everyday: 'Usual spending',
  saving: 'Saving',
}

/**
 * What a line is called on the card. Everyday spending is what is usually
 * spent between paydays, not what This paycheck leaves for it (which also
 * holds what the split puts away), so it is named for the usual.
 */
export const lineName = (line: TrackedLine): string =>
  line.kind === 'everyday' ? 'Your usual spending' : line.label

/** Each job's share of the paycheck, in order, leaving out jobs with nothing in them. */
export function jobTotals(split: TrackedSplit): { job: Job; cents: number }[] {
  return JOBS.map((job) => ({
    job,
    cents: split.lines
      .filter((line) => JOB_OF[line.kind] === job)
      .reduce((sum, line) => sum + line.amountCents, 0),
  })).filter((total) => total.cents > 0)
}

/**
 * Whether a line is a step to take. Everyday spending is a limit to stay
 * under, not a step, and a line that asks for nothing has nothing to do.
 */
export const isStep = (line: TrackedLine): boolean =>
  line.kind !== 'everyday' && line.amountCents > 0

/** How many steps are done, of how many: "2 of 5 done". */
export function stepsDone(split: TrackedSplit): { done: number; of: number } {
  const steps = split.lines.filter(isStep)
  return { done: steps.filter((line) => line.done).length, of: steps.length }
}

/** Why a line has its amount, with a bill's or minimum's due date: "... Due Dec 3." */
export function lineReason(line: TrackedLine, date: Dates): string {
  return line.dueDate ? `${line.reason} Due ${date(line.dueDate)}.` : line.reason
}

/** Whether everyday spending has run past what the split gives it. */
export const isOver = (line: TrackedLine): boolean =>
  line.kind === 'everyday' && line.doneCents > line.amountCents

/**
 * How far a line has got since payday, in words: spending so far against
 * its limit, a step done, or how much has gone toward it.
 */
export function progressWords(line: TrackedLine, money: Money): string {
  if (line.kind === 'everyday') {
    return isOver(line)
      ? `${money(line.doneCents - line.amountCents)} past your usual so far`
      : `${money(line.doneCents)} spent so far`
  }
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
  `Bills, card minimums and your usual spending come to ${money(cents)} more than this paycheck, so nothing is left to save this time.`

/** How the steps get checked off, said once on the card. */
export const CHECKS_OFF =
  'Steps check off on their own as your banks show the payments and transfers.'
