// The money free each month for cards, goals and savings, as the months ahead
// go: a payment that ends joins it, and a cost that comes once a year is paid
// from it in the month it comes. One reading for every date the plan gives. Pure.

import type { FirstMonth } from '../payoff.js'
import type { Ending } from './endings.js'

/** A cost that comes once a year, with no bill and nothing saved for it. */
export interface YearlyCost {
  name: string
  amountCents: number
  /** Months from today until it next comes. */
  inMonths: number
  /** Set when the name could be anyone's: what a model is shown instead (modelLabels.ts). */
  modelLabel?: string
}

/** Money that comes in once on top of the pay, like a tax refund. */
export interface Arrival {
  amountCents: number
  /** Months from today until it comes. */
  inMonths: number
}

export interface FreeMoney {
  /** Free each month now, for cards, goals and savings, before any yearly cost. */
  monthlyCents: number
  /** Payments that end, their money free from the month after the last one. */
  endings: Pick<Ending, 'name' | 'monthlyCents' | 'inMonths'>[]
  /** Paid from the month each comes in, and the months after it when that one is not enough. */
  costs: YearlyCost[]
  /** Free as well in the month each comes in; none when left out. */
  arrivals?: Arrival[]
  /** How many months the first one ahead holds; 1 when left out. */
  firstMonth?: FirstMonth
}

const MONTHS_A_YEAR = 12

/** A monthly amount in this month ahead: the first one can hold more than a month of it. */
export const amountIn = (
  { firstMonth = 1 }: Pick<FreeMoney, 'firstMonth'>,
  month: number,
  monthlyCents: number,
): number => (month === 1 ? Math.round(monthlyCents * firstMonth) : monthlyCents)

/** What a month holds, with every payment that ended before it and what arrives in it. */
function comesIn(free: FreeMoney, month: number): number {
  const monthlyCents = free.endings
    .filter((one) => one.inMonths < month)
    .reduce((sum, one) => sum + one.monthlyCents, free.monthlyCents)
  const arriving = (free.arrivals ?? [])
    .filter((one) => Math.max(1, one.inMonths) === month)
    .reduce((sum, one) => sum + one.amountCents, 0)
  return amountIn(free, month, monthlyCents) + arriving
}

/** What comes due in a month: this month's costs count in the next, the first one planned. */
const comingIn = (costs: YearlyCost[], month: number): number =>
  costs
    .map(({ amountCents, inMonths }) => ({ amountCents, first: Math.max(1, inMonths) }))
    .filter(({ first }) => month >= first && (month - first) % MONTHS_A_YEAR === 0)
    .reduce((sum, { amountCents }) => sum + amountCents, 0)

/**
 * What is free in each month from now, 1 the next. Months may be asked for in
 * any order. A cost never takes `keepCents`, what the debts must be paid every
 * month: the rest of it waits for the next month.
 */
export function freeByMonth(free: FreeMoney, keepCents = 0): (month: number) => number {
  if (free.costs.length === 0) return (month) => comesIn(free, month)
  // Worked out as far as asked (index 0 is month 1), with what the costs are still owed.
  const known: number[] = []
  let owedCents = 0
  return (month) => {
    while (known.length < month) {
      const next = known.length + 1
      const has = comesIn(free, next)
      owedCents += comingIn(free.costs, next)
      const paid = Math.min(owedCents, Math.max(0, has - amountIn(free, next, keepCents)))
      owedCents -= paid
      known.push(has - paid)
    }
    return known[month - 1]!
  }
}

/** What each month has for the debts beyond their minimums, never below 0. */
export function beyondMinimums(free: FreeMoney, minimumsCents: number): (month: number) => number {
  const freeIn = freeByMonth(free, minimumsCents)
  return (month) => Math.max(0, freeIn(month) - amountIn(free, month, minimumsCents))
}

/** The same money on what a usual month leaves, which has a share of the yearly costs taken out already. */
export const atUsual = <Free extends FreeMoney>(free: Free, monthlyCents: number): Free => ({
  ...free,
  monthlyCents,
  costs: [],
})

/** The costs that come before something is done in this many months; null for never, so all of them do. */
export const costsWithin = (costs: YearlyCost[], months: number | null): YearlyCost[] =>
  costs.filter(({ inMonths }) => months === null || inMonths <= months)

/** A month of it with the yearly costs spread evenly, for the years once the list is done. */
export const freeEvenly = ({ monthlyCents, costs }: Omit<FreeMoney, 'endings'>): number =>
  monthlyCents - Math.round(costs.reduce((sum, one) => sum + one.amountCents, 0) / MONTHS_A_YEAR)
