// Where the pace the owner really spends at ends up, beside the plan, whose
// dates count on their budgets. Pure.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import type { Swing } from '../../../../server/src/domain/horizon/swing'
import type { Band } from '../../../../server/src/domain/retirement/projection'
import type { Outcome } from '../outcome'

export interface PaceGap {
  /** What it moves: the debt while there is any, else the first goal still to be met. */
  id: string
  /** The month it is done at the usual pace; null when it never is. */
  usualMonth: number | null
  /** Later than the plan has it, or sooner. */
  later: boolean
  /** The interest it costs past the plan's. */
  moreInterestCents: number
  /** How far a little spending moves the debt's date; null for a goal. */
  swing: Swing | null
}

/** The gap between the two; null when they end in the same month or no usual month is known. */
export function paceGap({
  order,
  now,
  usual,
  swing,
}: NonNullable<Outcome['ahead']>): PaceGap | null {
  if (!usual) return null
  const id = [CARDS, ...order].find((one) => one in now.doneIn && now.doneIn[one] !== 0)
  if (id === undefined) return null
  const planMonth = now.doneIn[id]!
  const usualMonth = usual.doneIn[id]!
  if (planMonth === usualMonth) return null
  return {
    id,
    usualMonth,
    later: (usualMonth ?? Infinity) > (planMonth ?? Infinity),
    moreInterestCents: Math.max(0, usual.interestCents - now.interestCents),
    swing: id === CARDS ? swing : null,
  }
}

/** Closer than this share of the plan's, the two are the same guess. */
const SAME_SHARE = 0.1

/** What the usual pace adds by retirement, when that is not about what the plan's budgets do. */
export function usualBy({
  addedBand,
  usualAddedBand,
}: Pick<Outcome, 'addedBand' | 'usualAddedBand'>): Band | null {
  if (!addedBand || !usualAddedBand) return null
  const apart = Math.abs(usualAddedBand.mid - addedBand.mid)
  return apart > addedBand.mid * SAME_SHARE ? usualAddedBand : null
}

/** What is owed each month at the usual pace, when it is worth drawing beside the plan's. */
export const usualOwed = (ahead: NonNullable<Outcome['ahead']>): number[] | null =>
  paceGap(ahead)?.id === CARDS ? ahead.usual!.owedByMonth : null
