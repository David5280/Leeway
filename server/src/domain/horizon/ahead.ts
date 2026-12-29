// The months ahead, for any choice the owner might make today: when the cards
// clear, when each goal is met, and what the interest comes to. The server
// uses it for the plan it suggests and the web app for the same plan as the
// owner drags it, so both always give the same dates. Pure.
//
// How a month goes. The money free each month (after bills, essentials, fun
// money and set-asides) pays the cards their minimums first. The rest goes
// down the owner's list, where the cards are one entry among the goals:
//   - a goal ahead of the cards takes what it needs before they get extra. One
//     with a share takes only that part while the cards still owe, as the
//     starter cushion does;
//   - the cards then take the rest until they are clear, by the payoff rule
//     every screen uses (payoff.ts), a cleared card's minimum rolling on;
//   - from then on every free dollar fills the goals left, first to last.
// An owner who chose to pay only minimums pays just those, for as long as the
// cards stay last in the list.
// A goal the budget sets money aside for gets that every month as well.
// A bill with a last payment, like a car loan, frees its money from the month
// after it, and a cost that comes once a year is paid from the month it comes
// in (retirement/freeMoney.ts).
//
// It assumes pay, bills and budgets stay as they are and that new card charges
// are paid off each month, so it is an estimate, and every screen says so.

import {
  MAX_MONTHS,
  planPayoff,
  startingMinimums,
  strategyFor,
  targetOrder,
  type Debt,
  type DebtOutcome,
  type PayoffRun,
} from '../payoff.js'
import type { SplitDebt } from '../playbook/split.js'
import {
  amountIn,
  atUsual,
  beyondMinimums,
  freeByMonth,
  type FreeMoney,
} from '../retirement/freeMoney.js'
import { debtsAfter } from '../playbook/debtsAfter.js'
import { Purse } from '../playbook/splitLine.js'
import { outcomesOf, owedNow, payoffDebts } from '../savings/planOutlook.js'
import type { PayoffOrder } from '../savings/planSettings.js'

/** The cards' own entry in the owner's list. */
export const CARDS = 'cards'

/** Something to save up for: a goal, the starter cushion or the rest of the emergency fund. */
export interface AheadGoal {
  id: string
  name: string
  remainingCents: number
  /** What the budget already sets aside for it each month, on top of the free money. */
  setAsideMonthlyCents: number
  /** The most of the free money it takes, in percent, while the cards still owe. */
  sharePercent: number
}

export interface AheadFacts extends FreeMoney {
  debts: SplitDebt[]
  payoffOrder: PayoffOrder
  /** Whether the owner's plan pays the cards only what they ask for. */
  minimumsOnly: boolean
  goals: AheadGoal[]
}

/** What the owner decides. */
export interface AheadChoice {
  /** Sent to the cards today, any minimum due before payday included. */
  toCardsCents: number
  /** Put toward the goals today, filling them in order. */
  toGoalsCents: number
  /** Goal ids and CARDS, first to last. */
  order: string[]
}

export interface Ahead {
  /** What is owed on the cards once today's payment is in (index 0), and after each month. */
  owedByMonth: number[]
  /** Put toward the goals in all, by month, from what goes to them today. */
  savedByMonth: number[]
  /** The month each entry in the list is done (0 is now); null when that is over 50 years away. */
  doneIn: Record<string, number | null>
  /** Interest the cards charge until they are clear. */
  interestCents: number
}

/** The cards and loans owing nothing once the payment today is in. */
export function paidOffBy(
  facts: Pick<AheadFacts, 'debts' | 'payoffOrder'>,
  toCardsCents: number,
): Set<string> {
  const left = debtsAfter(facts.debts, toCardsCents, facts.payoffOrder)
  const clear = left.filter((debt) => debt.paydownCents === 0 && debt.statementCents === 0)
  return new Set(clear.map((debt) => debt.accountId))
}

/** The goals either side of the cards in the owner's list. */
interface Goals {
  beforeCards: AheadGoal[]
  afterCards: AheadGoal[]
}

/** The free money a month has for the goals. */
interface MonthMoney {
  /** A monthly amount as this month holds it (freeMoney.ts amountIn). */
  inMonth: (monthlyCents: number) => number
  /** For the goals before the cards, and, once the cards are clear, the ones after them too. */
  freeCents: number
  /** What the cards leave as they clear, for the goals after them. */
  leftoverCents: number
  cardsOwe: boolean
}

interface Filled {
  metIn: Map<string, number | null>
  /** Taken from the free money each month (index 0 is month 1). */
  taken: number[]
  /** Saved in all, set-asides included, from 0 today. */
  saved: number[]
}

/** Fills goals first to last from each month's money, until all are met or the plan's limit. */
function fillGoals(
  { beforeCards, afterCards }: Goals,
  moneyIn: (month: number) => MonthMoney,
): Filled {
  const goals = [...beforeCards, ...afterCards]
  const left = new Map(goals.map((goal) => [goal.id, Math.max(0, goal.remainingCents)]))
  const metIn = new Map<string, number | null>()
  const filled: Filled = { metIn, taken: [], saved: [0] }
  const noteMet = (month: number) => {
    for (const { id } of goals) if (left.get(id) === 0 && !metIn.has(id)) metIn.set(id, month)
  }
  noteMet(0)
  for (let month = 1; month <= MAX_MONTHS && metIn.size < goals.length; month++) {
    const { inMonth, freeCents, leftoverCents, cardsOwe } = moneyIn(month)
    let saved = 0
    const fill = (goal: AheadGoal, purse: Purse, sharePercent: number) => {
      const need = left.get(goal.id)!
      const setAside = Math.min(need, inMonth(goal.setAsideMonthlyCents))
      const most = Math.floor((purse.left * sharePercent) / 100)
      const got = setAside + purse.take(Math.min(need - setAside, most))
      left.set(goal.id, need - got)
      saved += got
    }
    const free = new Purse(freeCents)
    for (const goal of beforeCards) fill(goal, free, cardsOwe ? goal.sharePercent : 100)
    filled.taken.push(freeCents - free.left)
    const rest = new Purse(leftoverCents + (cardsOwe ? 0 : free.left))
    for (const goal of afterCards) fill(goal, rest, 100)
    filled.saved.push(filled.saved.at(-1)! + saved)
    noteMet(month)
  }
  for (const { id } of goals) if (!metIn.has(id)) metIn.set(id, null)
  return filled
}

/** What is left of the cards' money in the month they clear. */
function leftoverWhenClear(plan: PayoffRun, budgetIn: (month: number) => number): number {
  const months = Array.from({ length: plan.months ?? 0 }, (_, index) => index + 1)
  const budget = months.reduce((sum, month) => sum + budgetIn(month), 0)
  return Math.max(0, budget - plan.owedByMonth[0]! - plan.totalInterestCents)
}

/** The goals once today's money for them is in, first to last, and how much of it they took. */
export function goalsAfter(goals: AheadGoal[], { order, toGoalsCents }: AheadChoice) {
  const purse = new Purse(Math.max(0, toGoalsCents))
  const place = (goal: AheadGoal) => order.indexOf(goal.id)
  const filled = [...goals]
    .sort((a, b) => place(a) - place(b))
    .map((goal) => ({
      ...goal,
      remainingCents: goal.remainingCents - purse.take(goal.remainingCents),
    }))
  return { goals: filled, savedCents: Math.max(0, toGoalsCents) - purse.left }
}

/** The owner's list split at the cards; every goal comes after them when they are not in it. */
function aroundCards(goals: AheadGoal[], order: string[]): Goals {
  const byId = new Map(goals.map((goal) => [goal.id, goal]))
  const goalsOf = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? [])
  const cardsAt = Math.max(0, order.indexOf(CARDS))
  return {
    beforeCards: goalsOf(order.slice(0, cardsAt)),
    afterCards: goalsOf(order.slice(cardsAt)),
  }
}

/** The cards from today until they are clear, beside the goals that share the money with them. */
interface PayDown {
  goals: Goals
  /** Put toward the goals today. */
  savedCents: number
  /** What a month has while the cards still owe. */
  whileOwing: (month: number) => MonthMoney
  /** What is still owed once today's payment is in. */
  owing: Debt[]
  /** The cards' minimums, once today's payment is in. */
  minimumsCents: number
  /** Paid to the cards in a month, minimums included. */
  budgetIn: (month: number) => number
  run: PayoffRun
}

/** Pays the cards down under a choice, `moreMonthlyCents` above or below what it leaves them. */
export function payDown(facts: AheadFacts, choice: AheadChoice, moreMonthlyCents = 0): PayDown {
  const started = goalsAfter(facts.goals, choice)
  const goals = aroundCards(started.goals, choice.order)
  const debts = payoffDebts(debtsAfter(facts.debts, choice.toCardsCents, facts.payoffOrder))
  const minimums = startingMinimums(debts)
  const spareIn = beyondMinimums(facts, minimums)

  // What the goals before the cards take is what the cards go without.
  const whileOwing = (month: number) => ({
    inMonth: (monthlyCents: number) => amountIn(facts, month, monthlyCents),
    freeCents: spareIn(month),
    leftoverCents: 0,
    cardsOwe: true,
  })
  const { taken } = fillGoals({ ...goals, afterCards: [] }, whileOwing)
  const minimumsOnly = facts.minimumsOnly && goals.afterCards.length === 0
  const plannedIn = (month: number) => (minimumsOnly ? 0 : spareIn(month) - (taken[month - 1] ?? 0))
  const extraIn = (month: number) =>
    Math.max(0, plannedIn(month) + amountIn(facts, month, moreMonthlyCents))
  const strategy =
    minimumsOnly && moreMonthlyCents <= 0 ? 'minimums' : strategyFor(facts.payoffOrder)
  return {
    goals,
    savedCents: started.savedCents,
    whileOwing,
    owing: debts,
    minimumsCents: minimums,
    budgetIn: (month) => amountIn(facts, month, minimums) + extraIn(month),
    run: planPayoff(debts, extraIn, strategy, facts.firstMonth),
  }
}

/** The months ahead under a choice; see the top of this file. */
export function lookAhead(facts: AheadFacts, choice: AheadChoice): Ahead {
  const { goals, savedCents, whileOwing, budgetIn, minimumsCents, run } = payDown(facts, choice)
  const freeIn = freeByMonth(facts, minimumsCents)
  const leftoverCents = leftoverWhenClear(run, budgetIn)
  const clearIn = run.months ?? Infinity
  const { metIn, saved } = fillGoals(goals, (month) => {
    if (month < clearIn) return whileOwing(month)
    if (month === clearIn) return { ...whileOwing(month), leftoverCents }
    return { ...whileOwing(month), freeCents: freeIn(month), cardsOwe: false }
  })
  return {
    owedByMonth: run.owedByMonth,
    savedByMonth: saved.map((cents) => cents + savedCents),
    doneIn: { ...Object.fromEntries(metIn), [CARDS]: run.months },
    interestCents: run.totalInterestCents,
  }
}

/**
 * The same months on what a usual month really leaves, where the plan counts
 * on the budgets. Null when it leaves nothing: then the debt only grows.
 */
export const lookAtUsual = (
  facts: AheadFacts,
  usualMonthlyCents: number,
  choice: AheadChoice,
): Ahead | null =>
  usualMonthlyCents > 0 ? lookAhead(atUsual(facts, usualMonthlyCents), choice) : null

/** One debt from now until it is gone. */
export interface DebtAhead extends DebtOutcome {
  /** What is owed on it now, before today's payment (index 0), and after each month. */
  owedByMonth: number[]
}

/** Every debt worth paying down early, each on its own. */
export interface DebtsAhead extends Pick<PayoffRun, 'months' | 'totalInterestCents'> {
  /** Paid in the first month in all, and the least of it the debts ask for. */
  monthlyCents: number
  minimumsCents: number
  /** The one extra goes to first; null once today's payment clears them all. */
  target: Pick<Debt, 'id' | 'name' | 'aprBps'> | null
  /** In the order they are paid off. */
  debts: DebtAhead[]
}

/**
 * The same months debt by debt, for a page that draws each one: with nothing
 * more or less a month, its date and interest are lookAhead's own.
 */
export function debtsAhead(
  facts: AheadFacts,
  choice: AheadChoice,
  moreMonthlyCents = 0,
): DebtsAhead {
  const { run, owing, minimumsCents } = payDown(facts, choice, moreMonthlyCents)
  const owed = owedNow(facts.debts, facts.payoffOrder)
  const nowOn = new Map(owed.map((debt) => [debt.id, debt.balanceCents]))
  return {
    months: run.months,
    totalInterestCents: run.totalInterestCents,
    // Once today clears every one, there is nothing left to pay next month.
    monthlyCents: run.debts.length > 0 ? run.monthlyPaymentCents : 0,
    minimumsCents,
    target: targetOrder(owing, strategyFor(facts.payoffOrder))[0] ?? null,
    debts: outcomesOf(owed, run).map((debt) => ({
      ...debt,
      // One that today's payment clears owes nothing from then on.
      owedByMonth: [nowOn.get(debt.id)!, ...(run.owedOnEach.get(debt.id) ?? [0, 0]).slice(1)],
    })),
  }
}
