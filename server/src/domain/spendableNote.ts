// The one line that explains what can be spent now (spendable.ts): why the
// cash leads, what has been taken out of it, or why nothing is safe to spend.
// Every screen, email, summary and the AI quote this line, never their own. Pure.

import { addDays } from '../lib/dates.js'
import { listed, shortDate } from '../lib/words.js'
import type { Spendable } from './spendable.js'

export type Money = (cents: number) => string

/** When money is safe to spend until, as the cash flow found it. */
type Until = Pick<Spendable, 'payday' | 'paydaySource' | 'paydayEstimate'>

/** "before payday on Nov 28", "before payday, best guess Nov 28", or the period's end when no payday is known. */
export function untilWords(
  { payday, paydaySource, paydayEstimate }: Until,
  locale: string,
): string {
  if (paydaySource === 'period_end') {
    // No employer paying yet: the budget period's end stands in, and the words say so.
    const end = shortDate(addDays(payday, -1), locale)
    return `by ${end}, when this budget period ends (no payday found yet)`
  }
  const day = shortDate(payday, locale)
  // A payday read from too few paychecks is a guess, and the words say so.
  return paydayEstimate ? `before payday, best guess ${day}` : `before payday on ${day}`
}

/** The figures a note is written from. */
export type NoteFacts = Until &
  Pick<
    Spendable,
    | 'safeCents'
    | 'shortfallCents'
    | 'overdraftCents'
    | 'planHeldCents'
    | 'cardChargesCents'
    | 'cardChargesSince'
    | 'uncoveredCents'
    | 'budgetLeftCents'
    | 'planLeftCents'
    | 'limitedBy'
  > & {
    /** Whether goals hold some of the budget back, so its room is said to be after them. */
    afterGoals: boolean
  }

/** The spending room and whether it is the paycheck plan's; null with neither a plan nor a budget. */
export function roomOf(facts: Pick<NoteFacts, 'planLeftCents' | 'budgetLeftCents'>) {
  if (facts.planLeftCents !== null) return { cents: facts.planLeftCents, plan: true }
  if (facts.budgetLeftCents !== null) return { cents: facts.budgetLeftCents, plan: false }
  return null
}

/**
 * The one line beside the lead figure: the cash falling short of the bills,
 * card charges leaving nothing safe to spend, the room (the paycheck plan's,
 * or else the budget's) being more than the cash, the room overspent while
 * the cash still has some, or, with no room, an overdraft; null when none.
 * Exported so a summary can write it again with its own money format.
 */
export function spendableNote(facts: NoteFacts, money: Money, locale: string): string | null {
  const until = untilWords(facts, locale)
  if (facts.shortfallCents > 0) return shortOfBills(facts, until, money)
  const room = roomOf(facts)
  const nothing = nothingSafe(facts, until, money, locale)
  // Past its room already, the lead says so itself; with some left, why it can't be spent.
  if (nothing) {
    return room !== null && room.cents > 0
      ? `${roomLeft(facts, room, money)}, but ${nothing}`
      : `${nothing[0]!.toUpperCase()}${nothing.slice(1)}`
  }
  const safe = money(facts.safeCents)
  const after = afterWords(facts, money, locale)
  // An overspent room leads with a negative figure; the cash still left says
  // whether that is a stretch or a real problem.
  if (room !== null && room.cents < 0 && facts.safeCents > 0) {
    const over = room.plan
      ? `You've spent ${money(-room.cents)} past your paycheck plan`
      : `Your budgets are ${money(-room.cents)} over`
    return `${over}, but you still have ${safe} you can safely spend ${until}.${after}`
  }
  if (room !== null && room.cents > facts.safeCents) {
    return `${roomLeft(facts, room, money)}, but you have ${safe} you can safely spend ${until}.${after}`
  }
  if (facts.limitedBy !== 'cash') return null
  // While the cash leads with no budget to compare, what is taken out of it
  // needs its why; an overdraft too, as its figure is red. Otherwise the
  // overdrawn account's own alert says it.
  if (facts.planHeldCents + facts.cardChargesCents > 0) {
    return `You can safely spend ${safe} ${until}.${after}`
  }
  if (facts.overdraftCents === 0) return null
  return `An overdrawn account needs ${money(facts.overdraftCents)} to get back to zero.`
}

/** How far checking falls short of what has to leave it before payday. */
function shortOfBills(facts: NoteFacts, until: string, money: Money): string {
  const owed = facts.overdraftCents > 0 ? 'the bills and overdraft' : 'the bills'
  // Against a guessed payday some of those bills may fall after pay comes.
  const is = facts.paydayEstimate ? 'may be' : 'is'
  return `Checking ${is} ${money(facts.shortfallCents)} short of ${owed} ${until}.`
}

/** What the room still has: "Your paycheck plan has $400 left to spend", or the budget's. */
function roomLeft(
  { afterGoals }: Pick<NoteFacts, 'afterGoals'>,
  room: { cents: number; plan: boolean },
  money: Money,
): string {
  if (room.plan) return `Your paycheck plan has ${money(room.cents)} left to spend`
  return `Your budget has ${money(room.cents)} left${afterGoals ? ' after goals' : ''}`
}

/** "you still owe on card charges since Dec 11": a purchase check says it too (afford.ts). */
export const owedOnCards = (
  { cardChargesSince }: Pick<NoteFacts, 'cardChargesSince'>,
  locale: string,
): string => `you still owe on card charges since ${shortDate(cardChargesSince, locale)}`

/** "your money plan holds for cards, savings and later bills". */
const PLAN_HOLDS = 'your money plan holds for cards, savings and later bills'

/**
 * Why nothing is safe to spend once card charges have used up the cash, as
 * the end of a sentence; null while some is, or without charges to blame.
 */
function nothingSafe(facts: NoteFacts, until: string, money: Money, locale: string): string | null {
  const { cardChargesCents, uncoveredCents, planHeldCents } = facts
  if (facts.safeCents > 0 || cardChargesCents === 0) return null
  const charges = `${money(cardChargesCents)} ${owedOnCards(facts, locale)}`
  const why = () => {
    // The bills and the plan alone used it all, so none of the charges fit.
    if (uncoveredCents >= cardChargesCents) return `checking has nothing left for the ${charges}`
    if (uncoveredCents === 0) return `the ${charges} takes all that checking has left`
    return `the ${charges} is ${money(uncoveredCents)} more than checking has left`
  }
  const plan = planHeldCents > 0 ? `, after ${money(planHeldCents)} ${PLAN_HOLDS}` : ''
  return `nothing is safe to spend ${until}: ${why()}${plan}.`
}

/** What safe to spend already has out of it, as a sentence of its own; empty when only the bills are. */
function afterWords(facts: NoteFacts, money: Money, locale: string): string {
  const parts = [
    facts.cardChargesCents > 0 && `${money(facts.cardChargesCents)} ${owedOnCards(facts, locale)}`,
    facts.planHeldCents > 0 && `${money(facts.planHeldCents)} ${PLAN_HOLDS}`,
    facts.overdraftCents > 0 && `${money(facts.overdraftCents)} to bring an overdraft back to zero`,
  ].filter((part) => part !== false)
  return parts.length > 0 ? ` That is after ${listed(parts)}.` : ''
}
