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

/** The theme's quiet color, for what is no one category. */
export const QUIET = 'var(--muted)'

/** One place the money went, as the bar, its key and the sheet behind it all show it. */
export interface LimitPlace {
  key: string
  categoryId: string | null
  name: string
  color: string
  cents: number
}

/** Every category it went to, the most first; one that got more back than it spent is below zero. */
export const limitPlaces = ({ parts }: Pick<SpendingLimit, 'parts'>): LimitPlace[] =>
  parts.map(({ categoryId, name, color, cents }) => ({
    key: categoryId ?? 'unsorted',
    categoryId,
    name,
    color: color ?? QUIET,
    cents,
  }))

/** Each place's length along the bar and the limit's, as percents of the larger of the limit and what was spent. */
export interface LimitSplit {
  segments: (Pick<LimitPlace, 'key' | 'color'> & { percent: number })[]
  limitPercent: number
}

export function limitSplit(limit: SpendingLimit): LimitSplit {
  const { spentCents, limitCents } = limit
  // One below zero got more back than it spent, so it is no place money went.
  const went = limitPlaces(limit).filter(({ cents }) => cents > 0)
  const wentCents = went.reduce((sum, { cents }) => sum + cents, 0)
  const whole = Math.max(limitCents, spentCents)
  const percent = (cents: number) => (whole > 0 ? (Math.max(0, cents) / whole) * 100 : 0)
  return {
    // Refunds elsewhere leave less spent in all than these add up to, so the bar ends at what was spent.
    segments: went.map(({ key, color, cents }) => ({
      key,
      color,
      percent: percent((cents / wentCents) * spentCents),
    })),
    limitPercent: percent(limitCents),
  }
}

/** How far past the limit, or how much of it is left and until when. */
export function standingWords(limit: SpendingLimit, money: Money, date: DateWords): string {
  const { leftCents, end } = limit
  if (leftCents < 0) return `${money(-leftCents)} past it`
  return `${money(leftCents)} left through ${date(end)}`
}

/** Days gone before a pace says anything: one big shop would make the first two look like a spree. */
const PACE_DAYS = 3

/** Under this a day apart, the pace and what is left are the same thing. */
const SAME_PACE_CENTS = 200

const dayWord = (days: number) => (days === 1 ? 'day' : 'days')

/**
 * What to do about it: how the pace so far sits with what is left a day, or,
 * once it is passed, how long is still to go. Null while nothing is spent.
 */
export function limitNote(limit: SpendingLimit, money: Money): string | null {
  const { by, spentCents, leftCents, limitCents, cumulative, days } = limit
  if (spentCents <= 0) return null
  // Today counts as a day to spend, as in every money a day.
  const toGo = days - cumulative.length + 1
  if (leftCents < 0) {
    const top = limitPlaces(limit)[0]
    const whole = by === 'plan' ? 'the whole plan' : 'all your budgets'
    const alone = top && top.cents > limitCents ? `${top.name} alone is past ${whole}. ` : ''
    const from = by === 'plan' ? 'comes out of your next paycheck' : 'takes you further over'
    return `${alone}With ${toGo} ${dayWord(toGo)} to go, anything more ${from}.`
  }
  const aDay = Math.floor(leftCents / toGo)
  const rest = `${money(aDay)} a day for the ${toGo} ${dayWord(toGo)} left`
  if (cumulative.length < PACE_DAYS) return `That leaves ${rest}.`
  const pace = Math.round(spentCents / cumulative.length)
  const so = `About ${money(pace)} a day so far, and ${rest}`
  if (pace > aDay + SAME_PACE_CENTS) {
    return `${so}: spend about ${money(pace - aDay)} a day less to stay inside.`
  }
  return `${so}, so this pace fits.`
}

/**
 * The day spending ran past the limit for good: the first of the days it has
 * been past it since. Null while there is some of it left.
 */
export function passedOn({ cumulative, limitCents }: SpendingLimit): string | null {
  const lastWithin = cumulative.findLastIndex((day) => day.cents <= limitCents)
  return cumulative[lastWithin + 1]?.date ?? null
}
