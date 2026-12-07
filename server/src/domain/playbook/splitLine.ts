// The building blocks the paycheck split (split.ts, splitCards.ts) shares:
// a line with its defaults, and the purse each step takes from.

import type { SplitLine } from './split.js'

/** A split line; the fields a kind does not use default to none. */
export const line = (
  fields: Partial<SplitLine> & Pick<SplitLine, 'kind' | 'label' | 'amountCents' | 'reason'>,
): SplitLine => ({
  accountId: null,
  goalId: null,
  dueDate: null,
  minimumCents: 0,
  interestSavedCents: 0,
  interestCents: 0,
  ...fields,
})

/** What is left of the paycheck; each step takes the lesser of what it needs and that. */
export class Purse {
  constructor(public left: number) {}

  take(needCents: number): number {
    const cents = Math.min(this.left, Math.max(0, needCents))
    this.left -= cents
    return cents
  }
}

/** The sum of the lines' amounts. */
export const total = (lines: SplitLine[]) => lines.reduce((sum, one) => sum + one.amountCents, 0)
