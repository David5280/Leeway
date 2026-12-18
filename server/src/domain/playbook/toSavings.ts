// What a paycheck moves into savings: the one line every paycheck plan
// shows, even at $0, so the owner always knows how much to move and, when
// it is nothing, why. The amount is the saving job's (jobs.ts), never worked
// out again; why it is $0 reads straight off the split's own lines. Pure.

import type { PaycheckJob } from './jobs.js'
import type { TrackedSplit } from './progress.js'

/**
 * Why nothing goes to savings this paycheck:
 *   - short: bills, minimums and essentials need more than the money;
 *   - cards: the owner's plan sends what is left to cards first;
 *   - spending: bills and spending money take it all.
 */
export type SavingsHold = 'short' | 'cards' | 'spending'

/** The card or loan that gets the first dollar beyond the minimums. */
export interface FirstCard {
  accountId: string
  name: string
  /** About how much interest a month it costs before this paycheck (SplitDebt). */
  interestCents: number
}

export interface ToSavings {
  /** What this paycheck moves into savings: the saving job's cents, 0 when it has none. */
  cents: number
  /** How much of it the banks show moved so far. */
  doneCents: number
  /** Why it is $0; null when something goes to savings, or without a split to say. */
  heldBy: SavingsHold | null
  /** For heldBy cards, the card it goes to first; null otherwise. */
  firstCard: FirstCard | null
}

/** The split's first card or loan given more than its minimum, in the payoff order the lines keep. */
function firstCardOf(split: TrackedSplit): FirstCard | null {
  const card = split.lines.find(
    (line) => line.kind === 'debt' && line.amountCents > line.minimumCents,
  )
  return card
    ? { accountId: card.accountId!, name: card.label, interestCents: card.interestCents }
    : null
}

/** The paycheck's move to savings, from its jobs and the split they came from. */
export function toSavings(split: TrackedSplit | null, jobs: PaycheckJob[]): ToSavings {
  const saving = jobs.find((job) => job.kind === 'saving')
  const moved = { cents: saving?.cents ?? 0, doneCents: saving?.doneCents ?? 0 }
  if (moved.cents > 0 || split === null) return { ...moved, heldBy: null, firstCard: null }
  if (split.shortCents > 0) return { ...moved, heldBy: 'short', firstCard: null }
  const firstCard = firstCardOf(split)
  return { ...moved, heldBy: firstCard ? 'cards' : 'spending', firstCard }
}
