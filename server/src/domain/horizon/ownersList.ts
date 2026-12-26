// What the owner is working through, as one list: the cards and everything to
// save up for, first to last. The months ahead (ahead.ts) go down it. Pure.

import type { SplitFacts } from '../playbook/split.js'
import type { PlanChoice } from '../savings/planSettings.js'
import { CARDS, type AheadChoice, type AheadGoal } from './ahead.js'

/** The starter cushion's entry in the owner's list, and the rest of the emergency fund's. */
export const CUSHION = 'cushion'
export const FUND = 'fund'

/**
 * Everything to save up for, in the owner's order, with the cards among them:
 * the starter cushion shares the free money with the cards, and the rest of
 * the emergency fund and the goals follow once the cards are clear. A plan
 * that pays statements in full has the cards before the cushion too, and one
 * that pays only minimums has them last. Pure.
 */
export function ownersList(
  emergency: SplitFacts['emergency'],
  goals: SplitFacts['goals'],
  setAsideMonthly: ReadonlyMap<string, number>,
  choice: Pick<PlanChoice, 'cardPlan' | 'cushionSharePercent'>,
): Pick<AheadChoice, 'order'> & { goals: AheadGoal[] } {
  const entry = (id: string, name: string, remainingCents: number, goalId: string | null) => ({
    id,
    name,
    remainingCents,
    setAsideMonthlyCents: (goalId && setAsideMonthly.get(goalId)) || 0,
    sharePercent: 100,
  })
  const { starterShortCents, shortCents, goalId } = emergency
  const cushion = {
    ...entry(CUSHION, 'Starter cushion', starterShortCents, null),
    sharePercent: choice.cushionSharePercent,
  }
  const rest = [
    entry(FUND, 'Emergency fund', shortCents - starterShortCents, goalId),
    ...goals.map((goal) => entry(goal.goalId, goal.name, goal.remainingCents, goal.goalId)),
  ]
  const open = (list: AheadGoal[]) => list.filter((goal) => goal.remainingCents > 0)
  const first = open([cushion])
  const after = open(rest)
  const ids = (list: AheadGoal[]) => list.map((goal) => goal.id)
  const order = {
    split: [...ids(first), CARDS, ...ids(after)],
    statement: [CARDS, ...ids(first), ...ids(after)],
    minimums: [...ids(first), ...ids(after), CARDS],
  }[choice.cardPlan]
  return { goals: [...first, ...after], order }
}
