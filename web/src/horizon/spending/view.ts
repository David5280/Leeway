// What the Spending picture shows, worked out from get_spending_lately alone:
// how each stretch climbs day by day, how things stood on the day looked at,
// and what each category came to beside its usual. Pure.

import {
  lengthOf,
  spentIn,
  type SpendingCategory,
  type SpendingDay,
  type SpendingJob,
  type SpendingLately,
  type SpendingStretch,
} from '../../../../server/src/domain/spendingDays'
import { seasonAt } from '../../../../server/src/domain/usualSpending'
import { median } from '../../../../server/src/lib/money'
import { daysBetween, type IsoDate } from '../../lib/dates'

export { lengthOf }
export type { SpendingLately, SpendingStretch }

/** The day looked at: a stretch, and one of its days so far, each by its place. */
export interface Spot {
  stretch: number
  day: number
}

/** Bottom to top, as they are stacked. */
export const JOBS: readonly SpendingJob[] = ['everyday', 'fun', 'unsorted']

/** How many stretches there is room to tell apart. */
export const SHOWN = { wide: 7, narrow: 4 } as const

/** The latest stretches, as many as the picture has room for. */
export const latestStretches = (lately: SpendingLately, most: number): SpendingLately => ({
  ...lately,
  stretches: lately.stretches.slice(-most),
})

/** Today, in the stretch that is running. */
export function todayIn({ stretches }: SpendingLately): Spot {
  const stretch = stretches.length - 1
  return { stretch, day: stretches[stretch]!.days.length - 1 }
}

export const isToday = (lately: SpendingLately, spot: Spot): boolean => {
  const today = todayIn(lately)
  return spot.stretch === today.stretch && spot.day === today.day
}

/** The day looked at `offset` days after the first one shown; never one still to come. */
export function spotAt(lately: SpendingLately, offset: number): Spot {
  const { stretches } = lately
  const starts = stretches.map((one) => daysBetween(stretches[0]!.start, one.start))
  const whole = Math.max(0, Math.floor(offset))
  const stretch = starts.findLastIndex((start) => start <= whole)
  const last = stretches[stretch]!.days.length - 1
  return { stretch, day: Math.min(whole - starts[stretch]!, last) }
}

/** How many days after the first one shown the day looked at is. */
export const offsetOf = ({ stretches }: SpendingLately, { stretch, day }: Spot): number =>
  daysBetween(stretches[0]!.start, stretches[stretch]!.start) + day

/** What was spent by the end of a day, by what it was for. */
export interface Climb extends Record<SpendingJob, number> {
  totalCents: number
}

/** What a stretch had spent by the end of each day so far. */
export function climbOf(
  stretch: SpendingStretch,
  categories: Pick<SpendingCategory, 'categoryId' | 'job'>[],
): Climb[] {
  const jobs = new Map(categories.map((one) => [one.categoryId, one.job]))
  const soFar: Record<SpendingJob, number> = { everyday: 0, fun: 0, unsorted: 0 }
  return stretch.days.map((day) => {
    for (const { categoryId, cents } of day.spent)
      soFar[jobs.get(categoryId) ?? 'unsorted'] += cents
    const totalCents = JOBS.reduce((sum, job) => sum + soFar[job], 0)
    return { ...soFar, totalCents: Math.max(0, totalCents) }
  })
}

export interface DayStanding {
  date: IsoDate
  /** Spent that day, and since the stretch began. */
  dayCents: number
  soFarCents: number
  /** Left of what the stretch was held to, below zero once past it; null where it was held to nothing. */
  leftCents: number | null
  /** The category most of that day went to; null on a day with no spending. */
  most: { name: string; cents: number } | null
}

const totalOf = ({ spent }: SpendingDay) => spent.reduce((sum, part) => sum + part.cents, 0)

/** How things stood at the end of the day looked at. */
export function standingOn(lately: SpendingLately, { stretch: at, day }: Spot): DayStanding {
  const stretch = lately.stretches[at]!
  const names = new Map(lately.categories.map((one) => [one.categoryId, one.name]))
  const { date, spent } = stretch.days[day]!
  const soFarCents = climbOf(stretch, lately.categories)[day]!.totalCents
  const most = spent.reduce<DayStanding['most']>(
    (best, { categoryId, cents }) =>
      cents > (best?.cents ?? 0) ? { name: names.get(categoryId)!, cents } : best,
    null,
  )
  return {
    date,
    dayCents: totalOf(stretch.days[day]!),
    soFarCents,
    leftCents: stretch.limitCents === null ? null : stretch.limitCents - soFarCents,
    most,
  }
}

/** A category over a stretch, beside what as many days usually cost there. */
export interface CategoryRow extends Omit<SpendingCategory, 'usualCents'> {
  cents: number
  /** Null with too few usual days to say. */
  usualCents: number | null
  /** How far above usual it ran; 0 when it did not. */
  extraCents: number
}

/** Each category a stretch spent in, the most first; one refunds brought to nothing is left out. */
export function categoryRows(lately: SpendingLately, at: number): CategoryRow[] {
  const stretch = lately.stretches[at]!
  // Usual is for a whole stretch as long as the running one, so it is taken by the day.
  const part = stretch.days.length / lengthOf(lately.stretches.at(-1)!)
  const spent = spentIn(stretch.days)
  return lately.categories
    .map((category): CategoryRow => {
      const cents = spent.get(category.categoryId) ?? 0
      const usualCents =
        category.usualCents === null ? null : Math.round(category.usualCents * part)
      return {
        ...category,
        cents,
        usualCents,
        extraCents: usualCents === null ? 0 : Math.max(0, cents - usualCents),
      }
    })
    .filter((row) => row.cents > 0)
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
}

/** Money back beyond what a stretch spent in a category, for what was bought before it: how far its rows add up past its total. */
export function moneyBack(lately: SpendingLately, at: number): number {
  const spent = [...spentIn(lately.stretches[at]!.days).values()]
  return spent.reduce((sum, cents) => sum + Math.max(0, -cents), 0)
}

/** How the finished stretches did against what they were held to, the holidays aside: no plan is made for those. */
export interface PlanRecord {
  /** Those that had a plan, and those that went past it. */
  held: number
  past: number
  /** What going past it usually came to; 0 when none did. */
  pastByCents: number
}

export function planRecord({ stretches }: SpendingLately): PlanRecord {
  const held = stretches
    .slice(0, -1)
    .filter((one) => one.limitCents !== null && !seasonAt(one.start) && !seasonAt(one.end))
  const past = held.map((one) => one.spentCents - one.limitCents!).filter((cents) => cents > 0)
  return { held: held.length, past: past.length, pastByCents: past.length ? median(past) : 0 }
}

/** Under this much, or this share of usual, above it is an ordinary week, not worth a word. */
const WORTH_SAYING_CENTS = 2_000
const WORTH_SAYING_SHARE = 0.2

/** The category running furthest above its usual, when it is far enough to matter. */
export function runningHigh(rows: CategoryRow[]): CategoryRow | null {
  const high = rows.filter(
    ({ usualCents, extraCents }) =>
      extraCents >= WORTH_SAYING_CENTS && extraCents >= (usualCents ?? 0) * WORTH_SAYING_SHARE,
  )
  return high.sort((a, b) => b.extraCents - a.extraCents)[0] ?? null
}

/** The one place to spend less so the stretch ends inside what it is held to. */
export interface Easing {
  name: string
  /** What it usually takes over the days still to come, and how many those are. */
  usualCents: number
  days: number
  /** How much less to spend there: no more than it usually takes. */
  lessCents: number
  /** How far past that still leaves it; 0 when it ends inside. */
  stillPastCents: number
}

/**
 * Where to spend less when the pace ends past the line: the biggest of the
 * things that are for fun, since taking the same off it is felt the least.
 * Null when the pace ends inside, or nothing for fun is big enough to help.
 */
export function easing({ stretches, categories }: SpendingLately): Easing | null {
  const running = stretches.at(-1)!
  const { limitCents, projectedCents } = running
  if (limitCents === null || projectedCents === null || projectedCents <= limitCents) return null
  const pastCents = projectedCents - limitCents
  // Counted as the projection counts them: the days after today.
  const days = lengthOf(running) - running.days.length
  const toCome = (one: SpendingCategory) =>
    Math.round(((one.usualCents ?? 0) * days) / lengthOf(running))
  const biggest = categories
    .filter((one) => one.job === 'fun')
    .map((one) => ({ name: one.name, usualCents: toCome(one) }))
    .sort((a, b) => b.usualCents - a.usualCents)[0]
  if (!biggest || biggest.usualCents < WORTH_SAYING_CENTS) return null
  const lessCents = Math.min(pastCents, biggest.usualCents)
  return { ...biggest, days, lessCents, stillPastCents: pastCents - lessCents }
}
