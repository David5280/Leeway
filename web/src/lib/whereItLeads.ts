// Where the owner's savings lead by the age they plan to stop: what they
// could come to, what that pays a month, and what would change it most. The
// server's own projection, run again in the browser, so moving a slider
// answers at once and agrees with every other screen. Pure.

import {
  retirementPlan,
  withMore,
  type Projection,
  type RetirementInput,
} from '../../../server/src/domain/retirement/plan'

export interface Leads extends Pick<
  Projection,
  'atAge' | 'yearsToGo' | 'band' | 'contribution' | 'savingsAtRetirement'
> {
  /** What the savings alone could pay a month, in the middle case. */
  monthlyCents: number
  /** What the extra adds by then, in the middle case. */
  addsCents: number
}

const projected = (facts: RetirementInput) => retirementPlan(facts).projection
const middle = (projection: Projection) => projection.savingsAtRetirement.mid

/** With this much more put in every month; null until an age is known. */
export function leadsTo(facts: RetirementInput, moreCents: number): Leads | null {
  const now = projected(facts)
  if (!now) return null
  const then = moreCents === 0 ? now : projected(withMore(facts, moreCents))!
  const { atAge, yearsToGo, band, savingsAtRetirement, income } = then
  return {
    ...{ atAge, yearsToGo, band, savingsAtRetirement, contribution: now.contribution },
    monthlyCents: income.savings.mid,
    addsCents: middle(then) - middle(now),
  }
}

/** What one change would add by then, in the middle case. */
export interface Change {
  kind: 'freed' | 'more' | 'later'
  addsCents: number
}

/** The amount a month, and the years, each change is worked out on. */
export const MORE_CENTS = 10_000
export const YEARS_LATER = 2

/**
 * What would change it most, the biggest first. `freedCents` is what the money
 * free once the cards and goals are done could add (get_horizon's later).
 */
export function changesTo(facts: RetirementInput, freedCents: number): Change[] {
  const now = projected(facts)
  if (!now || now.yearsToGo === 0) return []
  const retirementAge = now.atAge + YEARS_LATER
  const later = projected({ ...facts, assumptions: { ...facts.assumptions, retirementAge } })!
  const changes: Change[] = [
    { kind: 'freed', addsCents: freedCents },
    { kind: 'more', addsCents: leadsTo(facts, MORE_CENTS)!.addsCents },
    { kind: 'later', addsCents: middle(later) - middle(now) },
  ]
  return changes.filter((change) => change.addsCents > 0).sort((a, b) => b.addsCents - a.addsCents)
}

/** The most the slider goes to, and its step. */
export const MOST_MORE_CENTS = 100_000
export const MORE_STEP_CENTS = 2_500
