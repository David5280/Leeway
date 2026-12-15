// What can be spent now, as every screen and summary leads with it: the
// spending room, held to what is safe to spend before payday (cashFlow.ts).
// Pure: the budget and the cash flow come in, nothing is read here.
//
// The room is the paycheck split's spending money left while a split is
// kept for the pay period (playbook/planHold.ts), so the figure Home leads
// with is the one the paycheck plan shows; before one is kept, the budget's.
// When the room is more than the cash can cover, the lesser figure leads and
// one short line says why, so "$1,404 left" never sits beside $178 in
// checking unexplained.

import { addDays, type IsoDate } from '../lib/dates.js'
import { shortDate } from '../lib/words.js'
import type { BudgetSummary } from './budget.js'
import type { CashFlow } from './cashFlow.js'

type Money = (cents: number) => string

export interface Spendable {
  /** Safe to spend before payday, never below zero (see cashFlow.ts). */
  safeCents: number
  /** How far bills and overdrafts before payday outrun the cash; 0 when they fit. */
  shortfallCents: number
  /** What overdrawn checking needs to get back to zero. */
  overdraftCents: number
  /** What the money plan still sends to cards and savings this pay period, taken out of safe to spend. */
  planHeldCents: number
  /** Left in the budgets after what goals hold back; null when nothing is budgeted. */
  budgetLeftCents: number | null
  /** The paycheck split's spending money left, below zero once spent past; null while no split is kept. */
  planLeftCents: number | null
  /** The figure to lead with: the lesser of the spending room and safe to spend; 0 when neither is known. */
  leadCents: number
  /**
   * Which the lead figure is: the paycheck plan's spending money, the
   * budget's room (no split kept yet), the cash, or 'none' with neither a
   * budget nor a checking balance: then nothing is known to spend, which is not $0.
   */
  limitedBy: 'plan' | 'budget' | 'cash' | 'none'
  /**
   * What can be spent a day, counting today: the lesser of the room a day
   * (the plan's until payday, or the budget's for the rest of its period) and
   * the cash's a day until payday (see dailyRoom). Every surface that says "a day" quotes this.
   */
  perDayCents: number
  /**
   * The days perDayCents is spread over, counting today: until payday when
   * the cash or the plan's money sets it, to the period's end when the
   * budget's room does. Every "for the next N days" beside it quotes this.
   */
  daysToSpend: number
  /** Whether a checking balance is known; without one the budget leads and the cash is not judged. */
  cashKnown: boolean
  /** The day money is safe to spend until, and where it came from. */
  payday: IsoDate
  /** The days until payday, counting today: the cash flow's daysToSpend, passed along. */
  daysToPayday: number
  paydaySource: CashFlow['paydaySource']
  paydayEstimate: boolean
  /**
   * One short line when the cash leads or falls short: the budget having
   * more room than the cash, the bills outrunning it, the budgets overspent
   * while checking still has room, or, with no budget to compare, an
   * overdraft. Null when the budget leads and the cash covers it.
   */
  note: string | null
  /**
   * Whether the note is a problem, the only time it is red: a shortfall
   * before a payday read from paychecks (not a guess), or an overdraft while
   * the cash leads. There is always a note then.
   */
  problem: boolean
}

/** Whether the spending room leads, the plan's or the budget's, rather than the cash. */
export function roomLeads(room: Pick<Spendable, 'limitedBy'>): boolean {
  return room.limitedBy === 'plan' || room.limitedBy === 'budget'
}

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
    | 'budgetLeftCents'
    | 'planLeftCents'
    | 'limitedBy'
  > & {
    /** Whether goals hold some of the budget back, so its room is said to be after them. */
    afterGoals: boolean
  }

/**
 * The one line beside the lead figure: the cash falling short, the room (the
 * paycheck plan's, or else the budget's) being more than the cash, the room
 * overspent while the cash still has some, or, with no room, an overdraft;
 * null when none. Exported so a summary can write it again with its own
 * money format.
 */
export function spendableNote(facts: NoteFacts, money: Money, locale: string): string | null {
  const until = untilWords(facts, locale)
  if (facts.shortfallCents > 0) {
    const owed = facts.overdraftCents > 0 ? 'the bills and overdraft' : 'the bills'
    // Against a guessed payday some of those bills may fall after pay comes.
    const is = facts.paydayEstimate ? 'may be' : 'is'
    return `Checking ${is} ${money(facts.shortfallCents)} short of ${owed} ${until}.`
  }
  const overdraft = money(facts.overdraftCents)
  const after = afterWords(facts, money)
  const room = roomOf(facts)
  // An overspent room leads with a negative figure; the cash still left says
  // whether that is a stretch or a real problem.
  if (room !== null && room.cents < 0 && facts.safeCents > 0) {
    const over = room.plan
      ? `You've spent ${money(-room.cents)} past your paycheck plan`
      : `Your budgets are ${money(-room.cents)} over`
    return `${over}, but you still have ${money(facts.safeCents)} you can safely spend ${until}.${after}`
  }
  if (room !== null && room.cents > facts.safeCents) {
    const afterGoals = facts.afterGoals ? ' after goals' : ''
    const has = room.plan
      ? `Your paycheck plan has ${money(room.cents)} left to spend`
      : `Your budget has ${money(room.cents)} left${afterGoals}`
    return `${has}, but you have ${money(facts.safeCents)} you can safely spend ${until}.${after}`
  }
  if (facts.limitedBy !== 'cash') return null
  // While the cash leads with no budget to compare, the plan's hold needs its
  // why; an overdraft too, as its figure is red. Otherwise the overdrawn
  // account's own alert says it.
  if (facts.planHeldCents > 0)
    return `You can safely spend ${money(facts.safeCents)} ${until}.${after}`
  if (facts.overdraftCents > 0)
    return `An overdrawn account needs ${overdraft} to get back to zero.`
  return null
}

/** The spending room and whether it is the paycheck plan's; null with neither a plan nor a budget. */
function roomOf(facts: Pick<NoteFacts, 'planLeftCents' | 'budgetLeftCents'>) {
  if (facts.planLeftCents !== null) return { cents: facts.planLeftCents, plan: true }
  if (facts.budgetLeftCents !== null) return { cents: facts.budgetLeftCents, plan: false }
  return null
}

/** What safe to spend is after, as a sentence: the money plan's hold and any overdraft; '' for neither. */
function afterWords(facts: NoteFacts, money: Money): string {
  const parts = [
    facts.planHeldCents > 0 &&
      `${money(facts.planHeldCents)} your money plan sends to cards and savings`,
    facts.overdraftCents > 0 && `${money(facts.overdraftCents)} to bring an overdraft back to zero`,
  ].filter((part) => part !== false)
  return parts.length > 0 ? ` That is after ${parts.join(' and ')}.` : ''
}

/** How much room there is, and over how many days (counting today) it has to last. */
interface Room {
  cents: number
  days: number
}

/** A room's money a day, counting today; never below zero. */
const aDay = ({ cents, days }: Room) => Math.max(0, Math.floor(cents / Math.max(1, days)))

/**
 * A day's room, counting today: the lesser of the budget's room a day for
 * the rest of the period and the cash's a day until payday, or whichever is
 * known; never below zero. `budget` is null when nothing is budgeted, and
 * `cash` when no checking balance is known.
 */
export function dailyRoom(budget: Room | null, cash: Room | null): number {
  return tighterRoom(budget, cash)?.perDayCents ?? 0
}

/**
 * The room that gives the lesser day, with that day and the days it is
 * spread over; the budget's on a tie, as the figure it leads with is its own.
 * Null with neither.
 */
export function tighterRoom(
  budget: Room | null,
  cash: Room | null,
): { perDayCents: number; days: number } | null {
  const each = [budget, cash].filter((room) => room !== null)
  const tightest = each.reduce<Room | null>(
    (best, room) => (best === null || aDay(room) < aDay(best) ? room : best),
    null,
  )
  return tightest && { perDayCents: aDay(tightest), days: Math.max(1, tightest.days) }
}

/**
 * The budget's room held to what is safe to spend. `budget` is the current
 * period's; its per-day room counts today, as the cash flow's does.
 */
export function spendable(
  budget: BudgetSummary,
  cashFlow: CashFlow,
  money: Money,
  locale: string,
): Spendable {
  const budgetLeftCents = budget.totals.budgetedCents > 0 ? budget.totals.leewayCents : null
  const planLeftCents = cashFlow.planSpendingLeftCents
  const room = roomOf({ planLeftCents, budgetLeftCents })
  const limitedBy = leaderOf(room, cashFlow)
  const shown = {
    safeCents: cashFlow.safeCents,
    shortfallCents: cashFlow.shortfallCents,
    overdraftCents: cashFlow.overdraftCents,
    planHeldCents: cashFlow.planHeldCents,
    budgetLeftCents,
    planLeftCents,
    limitedBy,
    payday: cashFlow.nextPayday,
    paydaySource: cashFlow.paydaySource,
    paydayEstimate: cashFlow.paydayEstimate,
  } satisfies Omit<NoteFacts, 'afterGoals'>
  const afterGoals = budget.totals.setAsideCents > 0
  const note = cashFlow.cashKnown ? spendableNote({ ...shown, afterGoals }, money, locale) : null
  // Red only for money short before a known payday, or owed back while the cash leads.
  const owedWhileCashLeads = limitedBy === 'cash' && cashFlow.overdraftCents > 0
  const surelyShort = cashFlow.shortfallCents > 0 && !cashFlow.paydayEstimate
  return {
    ...shown,
    leadCents: limitedBy === 'cash' ? cashFlow.safeCents : (room?.cents ?? 0),
    daysToPayday: cashFlow.daysToSpend,
    ...perDayOf(room, budget, cashFlow),
    cashKnown: cashFlow.cashKnown,
    note,
    problem: note !== null && (surelyShort || owedWhileCashLeads),
  }
}

type SpendingRoom = ReturnType<typeof roomOf>

/**
 * Which figure leads: the cash when it is less than the room, or the room
 * itself. No checking balance to go by (none linked yet): the room alone
 * says what is left, and with no room either, nothing is known.
 */
function leaderOf(room: SpendingRoom, cashFlow: CashFlow): Spendable['limitedBy'] {
  if (cashFlow.cashKnown && (room === null || cashFlow.safeCents < room.cents)) return 'cash'
  if (room === null) return 'none'
  return room.plan ? 'plan' : 'budget'
}

/**
 * A day's room counting today, and the days it covers: the plan's money
 * lasts until payday, the budget's to its period's end. With neither, the
 * days are the budget period's, as nothing is spread over them.
 */
function perDayOf(
  room: SpendingRoom,
  budget: BudgetSummary,
  cashFlow: CashFlow,
): Pick<Spendable, 'perDayCents' | 'daysToSpend'> {
  const roomDays = room?.plan ? cashFlow.daysToSpend : budget.period.daysToSpend
  const tighter = tighterRoom(
    room === null ? null : { cents: room.cents, days: roomDays },
    cashFlow.cashKnown ? { cents: cashFlow.safeCents, days: cashFlow.daysToSpend } : null,
  )
  return {
    perDayCents: tighter?.perDayCents ?? 0,
    daysToSpend: tighter?.days ?? budget.period.daysToSpend,
  }
}

/** The budget with its per-day room held to the cash, so "safe per day" means the same everywhere. */
export function withSafePerDay<B extends BudgetSummary>(budget: B, room: Spendable): B {
  if (budget.totals.safePerDayCents === null) return budget
  return { ...budget, totals: { ...budget.totals, safePerDayCents: room.perDayCents } }
}
