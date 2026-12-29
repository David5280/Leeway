// What can be spent now, as every screen and summary leads with it: the
// spending room, held to what is safe to spend before payday (cashFlow.ts).
// Pure: the budget and the cash flow come in, nothing is read here.
//
// The room is the paycheck split's spending money left while a split is
// kept for the pay period (playbook/planHold.ts), so the figure Home leads
// with is the one the paycheck plan shows; before one is kept, the budget's.
// When the room is more than the cash can cover, the lesser figure leads and
// one short line says why (spendableNote.ts), so "$1,404 left" never sits
// beside $178 in checking unexplained.

import type { IsoDate } from '../lib/dates.js'
import type { BudgetSummary } from './budget.js'
import type { CashFlow } from './cashFlow.js'
import { roomOf, spendableNote, type Money, type NoteFacts } from './spendableNote.js'

export interface Spendable {
  /** Safe to spend before payday, never below zero (see cashFlow.ts). */
  safeCents: number
  /** How far bills and overdrafts before payday outrun the cash; 0 when they fit. */
  shortfallCents: number
  /** What overdrawn checking needs to get back to zero. */
  overdraftCents: number
  /** What the money plan still holds for cards, savings and later bills this pay period, taken out of safe to spend. */
  planHeldCents: number
  /** What was put on cards since payday and is still to pay, taken out of safe to spend too. */
  cardChargesCents: number
  /** The payday the card charges are counted from. */
  cardChargesSince: IsoDate
  /** The bills still to be charged to a card before payday, taken out of safe to spend too. */
  cardBillsCents: number
  /** How far the bills, overdrafts, the plan's hold and what goes on cards together outrun the cash; 0 when they fit. */
  uncoveredCents: number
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
   * more room than the cash, the bills or the card charges outrunning it, the
   * budgets overspent while checking still has room, or, with no budget to
   * compare, an overdraft. Null when the budget leads and the cash covers it.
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
  const room = spendingRoom({ planLeftCents, budgetLeftCents }, budget, cashFlow)
  const limitedBy = leaderOf(room, cashFlow)
  const shown = {
    safeCents: cashFlow.safeCents,
    shortfallCents: cashFlow.shortfallCents,
    overdraftCents: cashFlow.overdraftCents,
    planHeldCents: cashFlow.planHeldCents,
    cardChargesCents: cashFlow.cardChargesCents,
    cardChargesSince: cashFlow.cardChargesSince,
    cardBillsCents: cashFlow.cardBillsCents,
    uncoveredCents: cashFlow.uncoveredCents,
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

/** What is left of the spending limit (spendingLimit.ts), and the days it has to last. */
interface SpendingRoom extends Room {
  /** Whether it is the paycheck plan's, rather than the budgets'. */
  plan: boolean
}

/**
 * The spending limit's room, counting today: the plan's money lasts until
 * payday, the budget's to its period's end. Null with neither.
 */
export function spendingRoom(
  facts: Parameters<typeof roomOf>[0],
  budget: Pick<BudgetSummary, 'period'>,
  cashFlow: Pick<CashFlow, 'daysToSpend'>,
): SpendingRoom | null {
  const room = roomOf(facts)
  return room && { ...room, days: room.plan ? cashFlow.daysToSpend : budget.period.daysToSpend }
}

/**
 * Which figure leads: the cash when it is less than the room, or the room
 * itself. No checking balance to go by (none linked yet): the room alone
 * says what is left, and with no room either, nothing is known.
 */
function leaderOf(room: SpendingRoom | null, cashFlow: CashFlow): Spendable['limitedBy'] {
  if (cashFlow.cashKnown && (room === null || cashFlow.safeCents < room.cents)) return 'cash'
  if (room === null) return 'none'
  return room.plan ? 'plan' : 'budget'
}

/**
 * A day's room counting today, and the days it covers. With neither a room
 * nor cash, the days are the budget period's, as nothing is spread over them.
 */
function perDayOf(
  room: SpendingRoom | null,
  budget: BudgetSummary,
  cashFlow: CashFlow,
): Pick<Spendable, 'perDayCents' | 'daysToSpend'> {
  const tighter = tighterRoom(
    room,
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
