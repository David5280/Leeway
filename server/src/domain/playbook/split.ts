// The paycheck split: every dollar of the new paycheck, and of the cash
// already in checking as it lands (carried.ts), given a job, in the order that
// costs the least interest and reaches goals soonest. Counting that cash too
// means a card statement due before the next payday is paid from all the
// money there is, with one answer for where every dollar goes. Pure.
// Suggestions only: nothing here, or anywhere, moves money.
//
// The order, each step taking what it needs from what is still left:
//   1. Musts: bills due before the next payday (or overdue from the last pay
//      period; plan.ts), each card or loan minimum due
//      by then, and essentials (what the essential budgets plan for between
//      paydays, beyond those bills). When these outrun the money, nothing
//      else gets a dollar and the split says how far short it is.
//   2. Fun money: what the other budgets plan for, so card money is never
//      what gets spent on fun.
//   3. What the budget already holds back for goals and sinking funds, then what
//      a later paycheck needs to cover its own bills (keepAhead.ts), as far as
//      it leaves enough to clear any statement still free of interest.
//   4. The cards beyond their minimums and a starter cushion, by the owner's
//      card plan (splitCards.ts).
//   5. The rest of the emergency fund, then open goals.
//   6. Whatever is still left, to savings or investing.
//
// Card spending comes out of essentials and fun money, so a card's line is
// the amount to bring its balance down by: paid on top of what is charged to it.
// Kept splits carry SPLIT_VERSION, so one kept in an older shape is planned
// again (keptPlans.ts).

import type { IsoDate } from '../../lib/dates.js'
import type { YearlyCost } from '../retirement/freeMoney.js'
import type { PlanChoice } from '../savings/planSettings.js'
import { debtLines, payCards } from './splitCards.js'
import { line, Purse, total } from './splitLine.js'

/**
 * The shape kept splits are in (6: the cash already in checking is planned
 * with the paycheck); a kept split of another version is planned again.
 */
export const SPLIT_VERSION = 6

/** Below this yearly rate, extra money goes to saving instead of paying a debt down early. */
export const LOW_RATE_BPS = 600

export const SPLIT_KINDS = [
  'bill',
  'debt',
  'essentials',
  'fun',
  'set_aside',
  'next_bills',
  'emergency_fund',
  'goal',
  'savings',
] as const

export type SplitKind = (typeof SPLIT_KINDS)[number]

export interface SplitLine {
  kind: SplitKind
  /** What it is for, in plain words: a bill's, debt's or goal's name, or the kind's own. */
  label: string
  amountCents: number
  /** Why this amount, in one short line. Never a date or an amount: the app formats those. */
  reason: string
  /** The card or loan a debt line pays; null for every other kind. */
  accountId: string | null
  /** The goal or sinking fund a set-aside, emergency fund or goal line saves toward, when there is one. */
  goalId: string | null
  /** A bill's due date, or a card's next minimum's, due this pay period or later; null otherwise. */
  dueDate: IsoDate | null
  /** The payday a next_bills line is kept for; left out by every other kind. */
  forPayday?: IsoDate
  /** For a debt line, the minimum due before payday within amountCents; 0 when none is due. */
  minimumCents: number
  /** For a debt line, about how much interest a month its extra saves; 0 otherwise. */
  interestSavedCents: number
  /** For a debt line, about how much interest a month the debt costs before this paycheck (SplitDebt); 0 otherwise. */
  interestCents: number
}

/** Worked out by the owner's plan choices; a change to any of them plans the pay period again. */
export interface PaycheckSplit extends PlanChoice {
  version: number
  paycheckCents: number
  /** Cash already in checking as the paycheck landed, planned with it (carried.ts). */
  carriedCents: number
  lines: SplitLine[]
  /** How far the musts (bills, minimums and essentials) outrun the money; 0 when they fit. */
  shortCents: number
  /** The categories fun money counts spending in (progress.ts); empty without budgets. */
  funCategoryIds: string[]
  /**
   * What each card and loan owed as it was planned, so the amounts can still
   * be explained once they are paid (cardShares.ts). Left out by splits kept
   * before this was recorded, until keepPlan.ts adds it.
   */
  debts?: SplitDebt[]
  /**
   * On an older split only: the day it was worked out, whose progress counts
   * from there (progressFacts.ts). A split now counts what was sent before it
   * was made as part of the plan (alreadySent.ts), so it needs no such day.
   */
  plannedOn?: IsoDate
}

export interface SplitBill {
  name: string
  amountCents: number
  /** Always a date for a bill in the plan; typed as the plan's line is. */
  dueDate: IsoDate | null
}

export interface SplitDebt {
  accountId: string
  name: string
  /** What is worth paying down early: the debt carried, never new charges (splitDebts.ts). */
  paydownCents: number
  /** What is left of the latest statement for it to cost no interest (liabilities/statement.ts); 0 without one. */
  statementCents: number
  /** Owed besides, on 0% payment plans no statement has asked for yet; left out with none. */
  laterCents?: number
  /** The latest statement's date; null without one, left out by splits kept before it was recorded. */
  statementDate?: IsoDate | null
  /**
   * Whether the statement costs no interest yet, but would at the card's rate
   * unless it is paid whole by its due date; left out by splits kept before it
   * was recorded.
   */
  startsCharging?: boolean
  /** Yearly rate in basis points; null when unknown, which leaves it to its minimum. */
  aprBps: number | null
  /**
   * What the debt costs a month in interest now: its whole balance at its
   * rate, the same figure get_card_interest gives; 0 when it charges none.
   */
  interestCents: number
  /** What is left of the next minimum, due this pay period or later; 0 when none is owed. */
  minimumCents: number
  /** The part of it due before the next payday; 0 when none is. */
  minimumDueCents: number
  /** When the next minimum is due; null when none is owed. */
  dueDate: IsoDate | null
  /**
   * Paid into a card this pay period before the plan was made (alreadySent.ts),
   * which the figures above already show gone; left out with nothing paid.
   */
  sentCents?: number
}

export interface SplitSetAside {
  goalId: string
  name: string
  /** One paycheck's share of what the budget holds back. */
  amountCents: number
  kind: 'set_aside' | 'sinking_fund'
  /** Set on one that saves for a tracked bill (SetAside). */
  forBill?: true
}

/** One paycheck's spending beyond the tracked bills (splitSpending.ts). */
export interface SplitSpending {
  essentialsCents: number
  funCents: number
  funCategoryIds: string[]
  /** False when there are no budgets yet, so essentials is usual spending instead. */
  fromBudgets: boolean
  /** The part of essentials there for card interest and bank fees; without budgets, what interest came to. */
  interestCents: number
}

export interface SplitFacts extends PlanChoice {
  paycheckCents: number
  /** Cash already in checking as the paycheck lands (carried.ts); 0 for a paycheck alone. */
  carriedCents: number
  /** Moved into savings this pay period before the plan is made (alreadySent.ts). */
  savedCents: number
  /** This pay period's bills, paid or not. */
  bills: SplitBill[]
  debts: SplitDebt[]
  spending: SplitSpending
  setAsides: SplitSetAside[]
  emergency: {
    goalId: string | null
    /** What the fund is short of the starter cushion. */
    starterShortCents: number
    /** What the fund is short of its full target, never less than of the starter. */
    shortCents: number
    /** Whether any account holds the fund yet (emergencyView.ts fundHome). */
    homed: boolean
  }
  /** Open goals other than the emergency fund, in the owner's order. */
  goals: { goalId: string; name: string; remainingCents: number }[]
  /**
   * What this paycheck holds for the cards beyond the minimums due, before
   * fun money, so they are paid off by the owner's date (debtFreeBy.ts); 0 without one.
   */
  debtFreeReserveCents: number
  /** The yearly costs the months until that date have to pay as they come; none without a date. */
  yearlyCosts: YearlyCost[]
  /** What a later paycheck needs from this one, and its payday; null when each covers its own. */
  keepAhead: { cents: number; payday: IsoDate } | null
}

/** What already went to the cards this pay period, before the plan is made. */
const sentToCards = ({ debts }: SplitFacts): number =>
  debts.reduce((sum, debt) => sum + (debt.sentCents ?? 0), 0)

/**
 * The budget's set-asides, from what was already saved and then as far as the
 * paycheck reaches; `held` records what each goal still gets.
 */
function setAsideLines(
  facts: SplitFacts,
  saved: Purse,
  purse: Purse,
  held: Map<string, number>,
): SplitLine[] {
  return facts.setAsides.flatMap((aside) => {
    const savedCents = saved.take(aside.amountCents)
    const toComeCents = purse.take(aside.amountCents - savedCents)
    held.set(aside.goalId, toComeCents)
    const amountCents = savedCents + toComeCents
    if (amountCents === 0) return []
    const reason =
      aside.kind === 'sinking_fund'
        ? "This paycheck's share of what you set aside for it."
        : "This paycheck's share of what your budget holds back for this goal."
    return [
      line({ kind: 'set_aside', label: aside.name, amountCents, reason, goalId: aside.goalId }),
    ]
  })
}

/** What clears every statement still free of interest, minimums aside; 0 when cards get only those. */
const toStayFree = ({ cardPlan, debts }: SplitFacts): number =>
  cardPlan === 'minimums'
    ? 0
    : debts
        .filter((debt) => debt.startsCharging)
        .reduce((sum, debt) => sum + debt.statementCents - debt.minimumDueCents, 0)

/**
 * What stays in checking for a later paycheck, as far as this one reaches;
 * none when that one covers its own. A statement that this one can clear before
 * it charges interest goes first: that costs more than being short later.
 */
function keepLines(facts: SplitFacts, purse: Purse): SplitLine[] {
  const { keepAhead } = facts
  const freeCents = toStayFree(facts)
  const room = freeCents <= purse.left ? purse.left - freeCents : purse.left
  const amountCents = purse.take(Math.min(keepAhead?.cents ?? 0, room))
  if (!keepAhead || amountCents === 0) return []
  return [
    line({
      kind: 'next_bills',
      label: 'Kept for a later paycheck',
      amountCents,
      reason: 'More is due from that one than it covers, so this stays in checking for it.',
      forPayday: keepAhead.payday,
    }),
  ]
}

/** The emergency fund's line from its starter cushion and its rest; none when both are 0. */
function emergencyLine(
  { goalId, homed }: SplitFacts['emergency'],
  starter: number,
  rest: number,
): SplitLine[] {
  if (starter + rest === 0) return []
  return [
    line({
      kind: 'emergency_fund',
      label: 'Emergency fund',
      amountCents: starter + rest,
      reason: emergencyReason(homed, rest),
      goalId,
    }),
  ]
}

/** Why the fund gets money, and where it goes while no account holds it yet. */
function emergencyReason(homed: boolean, rest: number): string {
  if (!homed) {
    return 'Keep it apart from spending money: link a savings account and move it there.'
  }
  return rest === 0
    ? "A starter safety fund, so a surprise bill doesn't land on a card."
    : 'Building your emergency fund toward its target.'
}

/** Open goals beyond what their set-asides already hold, as far as the paycheck reaches. */
function goalLines(facts: SplitFacts, purse: Purse, held: Map<string, number>): SplitLine[] {
  return facts.goals.flatMap((goal) => {
    const amountCents = purse.take(goal.remainingCents - (held.get(goal.goalId) ?? 0))
    if (amountCents === 0) return []
    const reason = 'Toward this goal, with costly debt and the emergency fund covered.'
    return [line({ kind: 'goal', label: goal.name, amountCents, reason, goalId: goal.goalId })]
  })
}

/**
 * The saving lines with what was already saved beyond the set-asides on the
 * first of them, the one progress gives it to (progress.ts), or on savings
 * with none left to fill.
 */
function withSaved(lines: SplitLine[], savedCents: number): SplitLine[] {
  if (savedCents === 0) return lines
  const [first = line({ kind: 'savings', amountCents: 0, ...THE_REST }), ...rest] = lines
  return [{ ...first, amountCents: first.amountCents + savedCents }, ...rest]
}

/** The bills due before payday, and essentials. */
function mustLines(facts: SplitFacts): { bills: SplitLine[]; essentials: SplitLine } {
  const bills = facts.bills.map((bill) =>
    line({
      kind: 'bill',
      label: bill.name,
      amountCents: bill.amountCents,
      reason: 'Due before your next payday.',
      dueDate: bill.dueDate,
    }),
  )
  const essentials = line({
    kind: 'essentials',
    label: 'Essentials',
    amountCents: Math.max(0, facts.spending.essentialsCents),
    reason: facts.spending.fromBudgets
      ? 'What your essential budgets plan for until payday, beyond the bills above.'
      : 'What you usually spend between paydays beyond bills, cards included.',
  })
  return { bills, essentials }
}

/** Why fun money is what it is: all the budgets allow, less for the debt free date or the musts, or none. */
function funReason(amountCents: number, wantedCents: number, trimmed: boolean): string {
  if (trimmed)
    return 'Less than your budgets allow, so your cards are paid off by the date you set.'
  if (amountCents === 0) return 'Nothing is left for fun once the musts are covered.'
  if (amountCents < wantedCents)
    return 'Less than your budgets allow: it is what is left once the rest is covered.'
  return 'What your other budgets allow until payday, to spend however you like.'
}

/**
 * Fun money, as far as the paycheck reaches once the cards have what the
 * debt free date needs; none when no budget plans for it.
 */
function funLine(facts: SplitFacts, purse: Purse): SplitLine[] {
  const wanted = facts.spending.funCents
  if (wanted <= 0) return []
  // Paying only minimums is a choice the date does not override; what already went to the cards counts toward it.
  const reserve =
    facts.cardPlan === 'minimums' ? 0 : facts.debtFreeReserveCents - sentToCards(facts)
  const room = Math.max(0, purse.left - Math.max(0, reserve))
  // Trimmed only when the date, not the musts, is what leaves fun money short.
  const trimmed = room < Math.min(wanted, purse.left)
  const amountCents = purse.take(Math.min(wanted, room))
  const reason = funReason(amountCents, wanted, trimmed)
  return [line({ kind: 'fun', label: 'Fun money', amountCents, reason })]
}

/** Where money goes once everything else is covered, and why. */
export const THE_REST = {
  label: 'Savings or investing',
  reason: 'Everything else is covered, so the rest can grow.',
}

/** The paycheck split, in order; see the top of this file. */
export function splitPaycheck(facts: SplitFacts): PaycheckSplit {
  const { bills, essentials } = mustLines(facts)
  const minimums = facts.debts.reduce((sum, debt) => sum + debt.minimumDueCents, 0)
  // What was already sent has its lines too, but is no longer here to give.
  const money = facts.paycheckCents + facts.carriedCents - sentToCards(facts) - facts.savedCents
  const left = money - total(bills) - minimums - essentials.amountCents
  const split = {
    version: SPLIT_VERSION,
    cardPlan: facts.cardPlan,
    payoffOrder: facts.payoffOrder,
    starterCushionCents: facts.starterCushionCents,
    cushionSharePercent: facts.cushionSharePercent,
    debtFreeBy: facts.debtFreeBy,
    paycheckCents: facts.paycheckCents,
    carriedCents: facts.carriedCents,
    funCategoryIds: facts.spending.funCategoryIds,
    debts: facts.debts,
  }
  if (left < 0) {
    const lines = [...bills, ...debtLines(facts.debts, new Map(), facts), essentials]
    const saved = withSaved([], facts.savedCents)
    return {
      ...split,
      lines: [...lines, ...funLine(facts, new Purse(0)), ...saved],
      shortCents: -left,
    }
  }

  const purse = new Purse(left)
  const fun = funLine(facts, purse)
  const held = new Map<string, number>()
  const saved = new Purse(facts.savedCents)
  const asides = setAsideLines(facts, saved, purse, held)
  const kept = keepLines(facts, purse)
  const fund = facts.emergency
  const fundHeld = fund.goalId ? (held.get(fund.goalId) ?? 0) : 0
  const { extras, cushionCents } = payCards(
    facts,
    purse,
    fund.starterShortCents - fundHeld,
    saved.left,
  )
  const rest = purse.take(fund.shortCents - fundHeld - cushionCents)
  const saving = [...emergencyLine(fund, cushionCents, rest), ...goalLines(facts, purse, held)]
  if (purse.left > 0) {
    saving.push(line({ kind: 'savings', amountCents: purse.take(purse.left), ...THE_REST }))
  }
  const debts = debtLines(facts.debts, extras, facts)
  return {
    ...split,
    lines: [
      ...bills,
      ...kept,
      ...debts,
      essentials,
      ...fun,
      ...asides,
      ...withSaved(saving, saved.left),
    ],
    shortCents: 0,
  }
}
