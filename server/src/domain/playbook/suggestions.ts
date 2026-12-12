// What to do with the leftover from the pay period that just closed: a few
// concrete suggestions from the financial profile, in the owner's order.
// Pure. Suggestions only: nothing here, or anywhere, moves money.
//
// The order follows the owner's money plan, so the leftover goes where the
// paycheck split would send it: a card costing 6% or more comes before the
// emergency fund, unless the plan pays only minimums. With Split with
// savings, the starter safety fund still comes first, as the split fills it
// first. Then goals, the card, the rest of the emergency fund, retirement and
// idle cash. Each takes what it needs from what is still left, so a small
// leftover goes to the first need and a large one reaches further down. An
// overspent period (or one that broke even) leaves nothing to suggest.

import type { IsoDate } from '../../lib/dates.js'
import type { CardPlan } from '../savings/planSettings.js'
import { LOW_RATE_BPS } from './split.js'

export const SUGGESTION_KINDS = [
  'emergency_fund',
  'goal',
  'debt',
  'retirement',
  'idle_cash',
] as const

export type SuggestionKind = (typeof SUGGESTION_KINDS)[number]

export interface Suggestion {
  kind: SuggestionKind
  /** What it is for, in plain words: a goal's or a debt's name, or the kind's own. */
  label: string
  /** The share of the leftover suggested for it. */
  amountCents: number
  /** Why, in one short line. Never a date: the app formats targetDate in the owner's locale. */
  reason: string
  /** A goal's target date; null for a goal with none and for every other kind. */
  targetDate: IsoDate | null
}

/** A goal that still needs money. */
export interface OpenGoal {
  name: string
  remainingCents: number
  targetDate: IsoDate | null
}

/** The debt with the highest known interest rate. */
export interface CostliestDebt {
  name: string
  balanceCents: number
  /** Yearly interest in basis points: 2499 is 24.99%. */
  aprBps: number
}

/** What a pay period would need to reach the savings rate target, and what the rate counts. */
export interface RetirementGap {
  cents: number
  targetPercent: number
  /** What the rate counts, as the savings rate meter says it: "counting only bank transfers". */
  counting: string
}

/** What the financial profile says each suggestion needs; null where it needs nothing. */
export interface SuggestionFacts {
  /** What the emergency fund is short of its target. */
  emergencyShortCents: number | null
  /** What it is short of the starter safety fund, within emergencyShortCents. */
  starterShortCents: number | null
  /** How the owner's money plan pays cards beyond their minimums. */
  cardPlan: CardPlan
  /** Open goals, most pressing first (see byUrgency). */
  goals: OpenGoal[]
  debt: CostliestDebt | null
  /** What a pay period would need to put away to reach the savings rate target. */
  retirement: RetirementGap | null
  /** What checking holds beyond what it needs until payday (idleCash.ts). */
  idleCents: number | null
}

/** At most this many goals are suggested, so the list stays short. */
export const MAX_GOALS = 2

/** A rate in basis points as words: 2499 is "24.99%". */
const rateWords = (bps: number) => `${(bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`

/** A past-due goal first, then the nearest target date, then one with no date. */
export function byUrgency(a: OpenGoal, b: OpenGoal): number {
  if (a.targetDate === b.targetDate) return a.name.localeCompare(b.name)
  if (a.targetDate === null) return 1
  if (b.targetDate === null) return -1
  return a.targetDate.localeCompare(b.targetDate)
}

/** One need: what it is, and how much of the leftover it could take. */
interface Need extends Omit<Suggestion, 'amountCents'> {
  needCents: number
}

/** The emergency fund's need, of a part of what it is short. */
function fundNeed(needCents: number, reason: string): Need {
  return { kind: 'emergency_fund', label: 'Emergency fund', needCents, reason, targetDate: null }
}

/**
 * What of the emergency fund comes before a costly card: all of it when the
 * plan pays only minimums or no card costs enough, the starter safety fund
 * with Split with savings, and none with Pay statements in full.
 */
function fundFirstCents(facts: SuggestionFacts): number {
  const short = facts.emergencyShortCents ?? 0
  const costly = facts.debt !== null && facts.debt.aprBps >= LOW_RATE_BPS
  if (!costly || facts.cardPlan === 'minimums') return short
  if (facts.cardPlan === 'split') return Math.min(short, facts.starterShortCents ?? 0)
  return 0
}

/** Every need in the owner's order, before any leftover is shared out. */
function orderedNeeds(facts: SuggestionFacts): Need[] {
  const list: Need[] = []
  const firstCents = fundFirstCents(facts)
  const restCents = (facts.emergencyShortCents ?? 0) - firstCents
  if (firstCents > 0) {
    const all = restCents === 0
    list.push(
      fundNeed(
        firstCents,
        all
          ? 'Your emergency fund is short of its target.'
          : 'A starter safety fund first, as your money plan fills it.',
      ),
    )
  }
  for (const goal of [...facts.goals].sort(byUrgency).slice(0, MAX_GOALS)) {
    list.push({
      kind: 'goal',
      label: goal.name,
      needCents: goal.remainingCents,
      reason: 'A goal still to reach.',
      targetDate: goal.targetDate,
    })
  }
  if (facts.debt) {
    list.push({
      kind: 'debt',
      label: facts.debt.name,
      needCents: facts.debt.balanceCents,
      reason: `Your highest interest debt, at ${rateWords(facts.debt.aprBps)}.`,
      targetDate: null,
    })
  }
  if (restCents > 0) {
    list.push(fundNeed(restCents, 'The rest of your emergency fund, after your costliest card.'))
  }
  if (facts.retirement?.cents) {
    const { cents, targetPercent, counting } = facts.retirement
    list.push({
      kind: 'retirement',
      label: 'Retirement',
      needCents: cents,
      // Never "short" or "behind": the bank may not see a 401(k) taken from pay (profile/lenses.ts).
      reason: `A nudge toward your ${targetPercent}% savings rate target, ${counting}.`,
      targetDate: null,
    })
  }
  if (facts.idleCents) {
    list.push({
      kind: 'idle_cash',
      label: 'Move to savings',
      needCents: facts.idleCents,
      reason: 'Checking holds more than it needs until payday.',
      targetDate: null,
    })
  }
  return list
}

/** The leftover shared out over the needs in order; only those given something are listed. */
export function suggestLeftover(leftoverCents: number, facts: SuggestionFacts): Suggestion[] {
  let left = Math.max(0, leftoverCents)
  const suggestions: Suggestion[] = []
  for (const { needCents, ...need } of orderedNeeds(facts)) {
    const amountCents = Math.min(left, Math.max(0, needCents))
    if (amountCents <= 0) continue
    left -= amountCents
    suggestions.push({ ...need, amountCents })
  }
  return suggestions
}
