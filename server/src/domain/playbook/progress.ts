// How far the owner has followed the paycheck split this pay period, from
// what the banks show. Pure: the facts are read in progressFacts.ts.
//
// Each line gets what has gone toward it so far and whether it is done:
//   - a bill is done once the plan sees it paid for that due date;
//   - a card or loan counts every payment into it since payday;
//   - the saving lines (set-asides, the emergency fund, goals, savings) share
//     what moved into savings and investment accounts since payday, filled in
//     the order the split lists them, since a transfer does not say what it
//     was for;
//   - essentials and fun money count what was spent (fun money in its own
//     categories, essentials the rest), and are never "done": each is a limit
//     to stay under, not a step to take.
// Nothing here moves money; it only reads what already happened.

import type { IsoDate } from '../../lib/dates.js'
import type { PaycheckSplit, SplitLine } from './split.js'

/** What went toward a line so far this pay period. */
export interface LineProgress {
  doneCents: number
  done: boolean
}

export type TrackedLine = SplitLine & LineProgress

/** The split kept for the pay period, with how far each line has got. */
export interface TrackedSplit extends Omit<PaycheckSplit, 'lines'> {
  periodStart: IsoDate
  nextPayday: IsoDate
  lines: TrackedLine[]
}

/** What the banks show since payday. */
export interface ProgressFacts {
  /** The bills the plan sees paid, by label and due date (billKey). */
  paidBills: Set<string>
  /** Payments into each card or loan since payday, by account id. */
  paidByAccount: Map<string, number>
  /** Money moved into savings and investment accounts since payday. */
  savedCents: number
  /** Spending since payday, bills left out. */
  spentCents: number
  /** The part of it in the fun money categories. */
  funSpentCents: number
}

/** How a bill is matched between the kept split and today's plan. */
export function billKey(label: string, dueDate: IsoDate | null): string {
  return `${label}|${dueDate ?? ''}`
}

/** Done once at least the amount asked went toward it (a zero line never is). */
const reached = (doneCents: number, amountCents: number) =>
  amountCents > 0 && doneCents >= amountCents

/** Each line of the split with its progress, given what the banks show. */
export function trackSplit(
  split: PaycheckSplit,
  period: { periodStart: IsoDate; nextPayday: IsoDate },
  facts: ProgressFacts,
): TrackedSplit {
  let saved = Math.max(0, facts.savedCents)
  const lines = split.lines.map((line): TrackedLine => {
    switch (line.kind) {
      case 'bill': {
        const paid = facts.paidBills.has(billKey(line.label, line.dueDate))
        return { ...line, doneCents: paid ? line.amountCents : 0, done: paid }
      }
      case 'debt': {
        const doneCents = line.accountId ? (facts.paidByAccount.get(line.accountId) ?? 0) : 0
        return { ...line, doneCents, done: reached(doneCents, line.amountCents) }
      }
      case 'essentials': {
        const doneCents = Math.max(0, facts.spentCents - Math.max(0, facts.funSpentCents))
        return { ...line, doneCents, done: false }
      }
      // Kept is not sent anywhere: it is there until the later paycheck lands.
      case 'next_bills':
        return { ...line, doneCents: 0, done: false }
      case 'fun':
        return { ...line, doneCents: Math.max(0, facts.funSpentCents), done: false }
      default: {
        // A set-aside, the emergency fund, a goal or savings: its share of
        // what was put away, in the split's order.
        const doneCents = Math.min(saved, line.amountCents)
        saved -= doneCents
        return { ...line, doneCents, done: reached(doneCents, line.amountCents) }
      }
    }
  })
  return { ...split, periodStart: period.periodStart, nextPayday: period.nextPayday, lines }
}
