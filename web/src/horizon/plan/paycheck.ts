// What the new Plan says of this paycheck, from the split alone: what still
// has to go out, what comes due first, and what is left to spend. Pure.

import {
  isLimit,
  isStep,
  stepsDone,
  type TrackedLine,
  type TrackedSplit,
} from '../../pages/plan/payday/splitText'

/** What a line still asks for; nothing once it is done or past what it was given. */
export const toGo = (line: TrackedLine): number =>
  line.done ? 0 : Math.max(0, line.amountCents - line.doneCents)

export interface PaycheckStanding {
  /** Steps done, of how many. */
  done: number
  of: number
  /** What the steps not done yet still take, and what the done ones took. */
  toGoCents: number
  sentCents: number
  /** Left of essentials and fun money together. */
  leftToSpendCents: number
  /** The step with the nearest date that is not done; null when none has a date. */
  nextDue: TrackedLine | null
}

const sum = (lines: TrackedLine[], cents: (line: TrackedLine) => number) =>
  lines.reduce((total, line) => total + cents(line), 0)

export function paycheckStanding(split: TrackedSplit): PaycheckStanding {
  const steps = split.lines.filter(isStep)
  const open = steps
    .filter((line) => !line.done && line.dueDate !== null)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
  return {
    ...stepsDone(split),
    toGoCents: sum(steps, toGo),
    // Paid past what was asked is still only this much of the plan.
    sentCents: sum(steps, (line) => Math.min(line.amountCents, line.doneCents)),
    leftToSpendCents: sum(split.lines.filter(isLimit), toGo),
    nextDue: open[0] ?? null,
  }
}
