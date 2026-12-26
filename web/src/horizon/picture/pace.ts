// Where the pace the owner really spends at ends up, beside the plan, whose
// dates count on their budgets. Pure.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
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
}

/** The gap between the two; null when they end in the same month or no usual month is known. */
export function paceGap({ order, now, usual }: NonNullable<Outcome['ahead']>): PaceGap | null {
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
  }
}

/** What is owed each month at the usual pace, when it is worth drawing beside the plan's. */
export const usualOwed = (ahead: NonNullable<Outcome['ahead']>): number[] | null =>
  paceGap(ahead)?.id === CARDS ? ahead.usual!.owedByMonth : null
