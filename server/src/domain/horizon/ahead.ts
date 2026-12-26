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
// A goal the budget sets money aside for gets that every month as well.
//
// It assumes pay, bills and budgets stay as they are and that new card charges
// are paid off each month, so it is an estimate, and every screen says so.

import { MAX_MONTHS, planPayoff, startingMinimums, type PayoffRun } from '../payoff.js'
import type { SplitDebt } from '../playbook/split.js'
import { payCards } from '../playbook/splitCards.js'
import { Purse } from '../playbook/splitLine.js'
import { payoffDebts } from '../savings/planOutlook.js'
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

export interface AheadFacts {
  debts: SplitDebt[]
  payoffOrder: PayoffOrder
  /** Free each month for cards, goals and savings. */
  monthlyCents: number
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

/**
 * The debts once a payment made today is in: shared out as the paycheck plan
 * shares it (splitCards.ts). A statement still free of interest that is not
 * paid whole becomes debt carried at the card's rate.
 */
export function debtsAfter(
  debts: SplitDebt[],
  toCardsCents: number,
  payoffOrder: PayoffOrder,
): SplitDebt[] {
  const minimums = new Purse(Math.max(0, toCardsCents))
  const paid = new Map(debts.map((debt) => [debt.accountId, minimums.take(debt.minimumDueCents)]))
  const { extras } = payCards(
    { cardPlan: 'split', cushionSharePercent: 0, payoffOrder, debts },
    minimums,
    0,
  )
  return debts.map((debt) => {
    const extra = extras.get(debt.accountId)
    const paidCents =
      paid.get(debt.accountId)! + (extra?.statementCents ?? 0) + (extra?.extraCents ?? 0)
    const owed = debt.startsCharging ? debt.statementCents : debt.paydownCents
    return {
      ...debt,
      paydownCents: Math.max(0, owed - paidCents),
      statementCents: Math.max(0, debt.statementCents - paidCents),
      startsCharging: false,
    }
  })
}

/** The cards and loans owing nothing once the payment today is in. */
export function paidOffBy(facts: AheadFacts, toCardsCents: number): Set<string> {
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
    const { freeCents, leftoverCents, cardsOwe } = moneyIn(month)
    let saved = 0
    const fill = (goal: AheadGoal, purse: Purse, sharePercent: number) => {
      const need = left.get(goal.id)!
      const setAside = Math.min(need, goal.setAsideMonthlyCents)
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
function goalsAfter(goals: AheadGoal[], { order, toGoalsCents }: AheadChoice) {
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

/** The months ahead under a choice; see the top of this file. */
export function lookAhead(facts: AheadFacts, choice: AheadChoice): Ahead {
  const started = goalsAfter(facts.goals, choice)
  const goals = aroundCards(started.goals, choice.order)
  const debts = payoffDebts(debtsAfter(facts.debts, choice.toCardsCents, facts.payoffOrder))
  const minimums = startingMinimums(debts)
  const beyondMinimums = Math.max(0, facts.monthlyCents - minimums)

  // What the goals before the cards take is what the cards go without.
  const whileOwing = { freeCents: beyondMinimums, leftoverCents: 0, cardsOwe: true }
  const { taken } = fillGoals({ ...goals, afterCards: [] }, () => whileOwing)
  const extraIn = (month: number) => beyondMinimums - (taken[month - 1] ?? 0)
  const plan = planPayoff(debts, extraIn, facts.payoffOrder === 'rate' ? 'avalanche' : 'snowball')
  const leftoverCents = leftoverWhenClear(plan, (month) => minimums + extraIn(month))

  const clearIn = plan.months ?? Infinity
  const { metIn, saved } = fillGoals(goals, (month) => {
    if (month < clearIn) return whileOwing
    if (month === clearIn) return { ...whileOwing, leftoverCents }
    return { freeCents: facts.monthlyCents, leftoverCents: 0, cardsOwe: false }
  })
  return {
    owedByMonth: plan.owedByMonth,
    savedByMonth: saved.map((cents) => cents + started.savedCents),
    doneIn: { ...Object.fromEntries(metIn), [CARDS]: plan.months },
    interestCents: plan.totalInterestCents,
  }
}
