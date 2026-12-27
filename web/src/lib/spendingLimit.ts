// The words and bar widths for the one spending limit (get_spending_limit):
// the paycheck plan's spending money while a plan is kept, or the budgets
// before one is. Spending leads with it, Home's lead draws it once it is
// passed, and the pace on both follows it, so every "over" is this one. Pure,
// so each case is tested alone.

import type { Output } from '../api/client'

export type SpendingLimit = NonNullable<Output<'get_spending_limit'>>
type By = SpendingLimit['by']
type Money = (cents: number) => string
type DateWords = (date: string) => string

interface LimitWords {
  /** At the end of its line on a chart. */
  name: string
  yours: string
  /** "your plan's $600". */
  whose: string
  /** Once it is passed. */
  past: string
}

/** What the limit is called. */
export const LIMIT_WORDS: Record<By, LimitWords> = {
  plan: { name: 'Plan', yours: 'your plan', whose: "your plan's", past: 'Past your plan' },
  budget: {
    name: 'Budget',
    yours: 'your budgets',
    whose: "your budgets'",
    past: 'Over budget',
  },
}

/** The period the limit covers, in a word: a paycheck for a plan, or the budget period's own, as with no limit. */
export const limitPeriod = (by: By | null, budgetWord: string): string =>
  by === 'plan' ? 'paycheck' : budgetWord

/** What went to one category, and what went everywhere else, beside the limit. */
export interface LimitSplit {
  /** The category most of it went to; null while nothing is spent. */
  top: { name: string; cents: number } | null
  restCents: number
  /** Each as a percent of the bar, whose whole is the larger of the limit and what was spent. */
  restPercent: number
  topPercent: number
  limitPercent: number
}

export function limitSplit({ parts, spentCents, limitCents }: SpendingLimit): LimitSplit {
  // One below zero got more back than it spent, so it is no place money went.
  const first = parts.find(({ cents }) => cents > 0)
  // A refund elsewhere can leave less spent in all than in the top category alone.
  const top = first ? { name: first.name, cents: Math.min(first.cents, spentCents) } : null
  const restCents = spentCents - (top?.cents ?? 0)
  const whole = Math.max(limitCents, spentCents)
  const percent = (cents: number) => (whole > 0 ? (Math.max(0, cents) / whole) * 100 : 0)
  return {
    top,
    restCents,
    restPercent: percent(restCents),
    topPercent: percent(top?.cents ?? 0),
    limitPercent: percent(limitCents),
  }
}

/** How far past the limit, or how much of it is left and until when. */
export function standingWords(limit: SpendingLimit, money: Money, date: DateWords): string {
  const { leftCents, end } = limit
  if (leftCents < 0) return `${money(-leftCents)} past it`
  return `${money(leftCents)} left through ${date(end)}`
}

/** The one thing worth noticing about where it went; null while nothing is spent. */
export function limitNote(limit: SpendingLimit, money: Money): string | null {
  const { top, restCents } = limitSplit(limit)
  if (!top || top.cents <= 0) return null
  const whole = limit.by === 'plan' ? 'the whole plan' : 'all your budgets'
  if (top.cents > limit.limitCents) {
    const alone = `${top.name} alone is past ${whole}.`
    return restCents > 0 ? `${alone} Everything else came to ${money(restCents)}.` : alone
  }
  if (restCents <= 0) return `All of it went to ${top.name}.`
  return `The most went to ${top.name}: ${money(top.cents)}.`
}

/**
 * The day spending ran past the limit for good: the first of the days it has
 * been past it since. Null while there is some of it left.
 */
export function passedOn({ cumulative, limitCents }: SpendingLimit): string | null {
  const lastWithin = cumulative.findLastIndex((day) => day.cents <= limitCents)
  return cumulative[lastWithin + 1]?.date ?? null
}
