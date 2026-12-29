// "Can I afford this?": a purchase checked against what is safe to spend
// before payday (cashFlow.ts), its category's budget, the one spending limit
// (spendingLimit.ts), how fast the owner usually spends, and what goals hold
// back. Pure: the cash flow, budget and what can be spent now (spendable.ts)
// come in, nothing is read here. Its money a day is the hero's (spendable.perDayCents), before
// and after the purchase, so every surface quotes the same figure.

import type { BudgetSummary } from './budget.js'
import { cashAfterBills, type CashFlow } from './cashFlow.js'
import { dailyRoom, spendingRoom, type Spendable } from './spendable.js'
import type { SpendingLimit } from './spendingLimit.js'
import { owedOnCards, untilWords } from './spendableNote.js'

export type Verdict = 'yes' | 'tight' | 'no'

export interface Affordability {
  verdict: Verdict
  /** Plain-language reasons, the deciding one first. */
  reasons: string[]
  amountCents: number
  /** Whether a checking balance was there to weigh it against; without one only the budget is weighed. */
  cashKnown: boolean
  /**
   * Cash left after the bills due by payday, any overdraft, what was put on
   * cards since payday and what the money plan holds back, once this is
   * bought: safe to spend less the purchase, negative when it does not fit;
   * null when the cash is unknown.
   */
  leftAfterBillsCents: number | null
  /** What goals set aside from the budget hold back this period. */
  goalsSetAsideCents: number
  /**
   * What can be spent a day, as the Overview's hero says it (the lesser of
   * the spending limit's room and the cash's until payday), before and once
   * this is bought; never below zero.
   */
  perDayBeforeCents: number
  perDayAfterCents: number
  /** The category's budget left once this is bought; null without a category budget. */
  categoryLeftCents: number | null
  /** What is left of the spending limit (get_spending_limit) once this is bought; null without one. */
  limitLeftCents: number | null
}

type Money = (cents: number) => string

/** Per-day room falling below this share of what it was counts as tight. */
const TIGHT_SHARE = 0.5

interface Reason {
  level: 'no' | 'tight'
  text: string
}

/**
 * "the $115 set aside for Road bike", or "the $165 set aside for your goals"
 * for several ("your goals and yearly costs" when sinking funds are among them).
 */
function heldFor(budget: BudgetSummary, money: Money): string {
  const { setAsides } = budget
  const amount = money(budget.totals.setAsideCents)
  if (setAsides.length === 1) return `the ${amount} set aside for ${setAsides[0]!.name}`
  const funds = setAsides.some((held) => held.kind === 'sinking_fund')
  return `the ${amount} set aside for your goals${funds ? ' and yearly costs' : ''}`
}

/** What a purchase is weighed against: the cash, the budget, and the budget's room held to the cash. */
interface Weighed {
  cashFlow: CashFlow
  budget: BudgetSummary
  room: Spendable
  /** What a day usually costs until the limit ends (usualDayCents); null when unknown. */
  usualDayCents: number | null
}

/**
 * What the owner usually spends on each day still to come before the limit
 * ends, repeating charges among them, as the limit projects it; null with no
 * limit, or on its last day.
 */
export function usualDayCents(limit: SpendingLimit | null): number | null {
  if (limit === null) return null
  const daysAhead = limit.days - limit.cumulative.length
  if (daysAhead <= 0) return null
  return Math.round((limit.projectedCents - limit.spentCents) / daysAhead)
}

/**
 * Whether the cash covers the purchase, the bills before payday and what is
 * already on cards since the last one ("no" if not: that money is spent),
 * then what the money plan still holds for cards, savings and later bills, and the goals
 * ("tight" when it dips into either: both can wait or change).
 */
function cashReason(
  { cashFlow, budget, room }: Weighed,
  amountCents: number,
  money: Money,
  locale: string,
): Reason | null {
  // Cash after the bills, any overdraft and the purchase, before the card charges and the plan's hold.
  const afterBills = cashAfterBills(cashFlow) - amountCents
  if (afterBills < 0) {
    const owed = cashFlow.overdraftCents > 0 ? 'the bills and overdraft' : 'the bills'
    // "before payday on Nov 27", or "before payday, best guess Nov 27" while payday is a guess.
    return {
      level: 'no',
      text: `It would leave ${money(-afterBills)} too little for ${owed} due ${untilWords(room, locale)}.`,
    }
  }
  const afterCards = afterBills - cashFlow.cardChargesCents
  if (cashFlow.cardChargesCents > 0 && afterCards < 0) {
    return {
      level: 'no',
      text: `It would leave ${money(-afterCards)} too little for the ${money(cashFlow.cardChargesCents)} ${owedOnCards(cashFlow, locale)}.`,
    }
  }
  if (afterCards < cashFlow.planHeldCents) {
    return {
      level: 'tight',
      text: `It would dip into the ${money(cashFlow.planHeldCents)} your money plan holds for cards, savings and later bills before payday.`,
    }
  }
  if (afterCards - cashFlow.planHeldCents < budget.totals.setAsideCents) {
    return {
      level: 'tight',
      text: `It would dip into ${heldFor(budget, money)}.`,
    }
  }
  return null
}

/** Whether the purchase more than halves what can be spent a day. */
function squeezeReason(perDay: { before: number; after: number }, money: Money): Reason | null {
  if (perDay.after >= perDay.before * TIGHT_SHARE) return null
  return {
    level: 'tight',
    text: `What you can spend a day would drop from ${money(perDay.before)} to ${money(perDay.after)}.`,
  }
}

/**
 * Whether the days left would have to cost less than they usually do. A
 * purchase no bigger than a usual day is in that day already, so it says nothing.
 */
function paceReason(
  { usualDayCents: usual }: Weighed,
  amountCents: number,
  perDayAfter: number,
  money: Money,
): Reason | null {
  if (usual === null || amountCents <= usual || perDayAfter >= usual) return null
  return {
    level: 'tight',
    text: `It fits if the days after it cost about ${money(perDayAfter)} each. Yours usually cost about ${money(usual)}.`,
  }
}

/** What is left of the purchase's category budget and of the spending limit, once it is bought. */
function roomAfter(
  { budget, cashFlow, room }: Weighed,
  categoryId: string | null,
  amountCents: number,
) {
  const row = budget.categories.find((c) => c.categoryId === categoryId)
  const limit = spendingRoom(room, budget, cashFlow)
  // Every purchase counts against the limit, sorted or not, but for a bill's own category.
  const counted = row?.status === 'bills' ? 0 : amountCents
  const categoryLeft = row?.leftCents ?? null
  return {
    name: row?.name ?? '',
    categoryLeftCents: categoryLeft === null ? null : categoryLeft - amountCents,
    limit: limit && { ...limit, cents: limit.cents - counted },
  }
}

/** Whether the purchase takes its category, or all spending, past its limit. */
function limitReason(
  after: ReturnType<typeof roomAfter>,
  budget: BudgetSummary,
  money: Money,
): Reason | null {
  const { name, categoryLeftCents, limit } = after
  if (categoryLeftCents !== null && categoryLeftCents < 0) {
    const text = `${name} would go ${money(-categoryLeftCents)} over budget this period.`
    return { level: 'tight', text }
  }
  if (limit === null || limit.cents >= 0) return null
  const past = money(-limit.cents)
  if (limit.plan) {
    const text = `It would take you ${past} past what your paycheck plan leaves to spend until payday.`
    return { level: 'tight', text }
  }
  // Money set aside for goals is what the budgets run into first.
  if (-limit.cents <= budget.totals.setAsideCents) {
    return { level: 'tight', text: `It fits the budgets only by using ${heldFor(budget, money)}.` }
  }
  return { level: 'tight', text: `Budgets overall would go ${past} over this period.` }
}

/** Said when there is no checking balance to weigh the purchase against. */
export const CASH_UNKNOWN_REASON =
  'Leeway has no checking balance yet, so this weighs the budget alone, not the cash.'

/** The one line for a purchase that fits. */
function fitsReason(room: Spendable, perDayAfter: number, money: Money): string {
  if (!room.cashKnown) return `It fits the budget. ${CASH_UNKNOWN_REASON}`
  return `It fits: you would still have about ${money(perDayAfter)} a day to spend.`
}

/**
 * Weighs a purchase three ways: whether the cash covers it and the bills due
 * by payday ("no" if not), whether it pushes a budget over or into what
 * goals hold back, and how much it squeezes what can be spent a day, against
 * a usual day or what it was (any of those makes it "tight"). With no checking balance the cash cannot be
 * weighed, so the budget alone decides, and the reasons say so.
 */
export function affordability(
  amountCents: number,
  weighed: Weighed,
  categoryId: string | null,
  money: Money,
  locale: string,
): Affordability {
  const { cashFlow, budget, room } = weighed
  const cashKnown = cashFlow.cashKnown
  // Safe to spend, or below zero by the shortfall when the bills already do not fit.
  const leftAfterBills = cashFlow.safeCents - cashFlow.shortfallCents - amountCents
  const after = roomAfter(weighed, categoryId, amountCents)
  const perDay = {
    before: room.perDayCents,
    // The same day's room the hero reads, with the purchase taken off both sides.
    after: dailyRoom(
      after.limit,
      cashKnown ? { cents: leftAfterBills, days: cashFlow.daysToSpend } : null,
    ),
  }
  const over = [
    cashKnown ? cashReason(weighed, amountCents, money, locale) : null,
    limitReason(after, budget, money),
  ].filter((reason) => reason !== null)
  // Past the cash or a limit, "it fits if" would not be true.
  const pace = over.length > 0 ? null : paceReason(weighed, amountCents, perDay.after, money)
  const squeeze = pace ?? squeezeReason(perDay, money)
  const reasons = squeeze ? [...over, squeeze] : over

  let verdict: Verdict = 'yes'
  if (reasons.length > 0) verdict = reasons.some((r) => r.level === 'no') ? 'no' : 'tight'
  const said = reasons.map((r) => r.text)
  return {
    verdict,
    reasons:
      verdict === 'yes'
        ? [fitsReason(room, perDay.after, money)]
        : [...said, ...(cashKnown ? [] : [CASH_UNKNOWN_REASON])],
    amountCents,
    cashKnown,
    leftAfterBillsCents: cashKnown ? leftAfterBills : null,
    goalsSetAsideCents: budget.totals.setAsideCents,
    perDayBeforeCents: perDay.before,
    perDayAfterCents: perDay.after,
    categoryLeftCents: after.categoryLeftCents,
    limitLeftCents: after.limit?.cents ?? null,
  }
}
