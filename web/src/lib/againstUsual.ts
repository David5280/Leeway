// What each category came to beside what as many days usually cost there, and
// which one stands out. Works from get_spending_lately alone, so Spending says
// the same in both looks. Pure.

import {
  lengthOf,
  spentIn,
  type SpendingCategory,
  type SpendingLately,
} from '../../../server/src/domain/spendingDays'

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

/** The days so far of the stretch running now, beside what as many usually cost in all. */
export interface SoFar {
  days: number
  spentCents: number
  usualCents: number
  rows: CategoryRow[]
}

/** Fewer days than this say nothing: one big shop would make them look like a spree. */
const DAYS_TO_TELL = 3

/** Null in a stretch's first days, with nothing spent, or with too few usual days to compare by. */
export function soFarBesideUsual(lately: SpendingLately): SoFar | null {
  const running = lately.stretches.at(-1)!
  const days = running.days.length
  const rows = categoryRows(lately, lately.stretches.length - 1)
  if (days < DAYS_TO_TELL || rows.length === 0) return null
  if (lately.categories.every((one) => one.usualCents === null)) return null
  // Every category counts, one with nothing spent yet too: that is part of running below.
  const usual = lately.categories.reduce((sum, one) => sum + (one.usualCents ?? 0), 0)
  const usualCents = Math.round((usual * days) / lengthOf(running))
  return { days, spentCents: running.spentCents, usualCents, rows }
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
