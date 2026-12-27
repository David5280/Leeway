// A year beside the one before it: the same finished months of both, so a year
// still running, or a history that starts partway through one, is never set
// against more months than it has. Pure.

import type { Category } from '../../api/client'
import { flowsFrom, type MonthlyTotals } from '../../lib/flows'
import { spentBy, yearIn } from './year'

/** One category in both years. */
export interface Changed {
  categoryId: string
  name: string
  nowCents: number
  beforeCents: number
}

export interface YearBeside {
  year: number
  before: number
  /** How many months of each are compared. */
  months: number
  inCents: { now: number; before: number }
  outCents: { now: number; before: number }
  /** The categories that moved the most, up or down, the biggest move first. */
  changed: Changed[]
}

/** Fewer months than this in both say little about a year. */
const LEAST_MONTHS = 3
const MOST_LISTED = 6
/** A category that moved less than this a month is about the same. */
const LEAST_MOVE_CENTS = 1_000

export const moveOf = ({ nowCents, beforeCents }: Changed): number => nowCents - beforeCents

const sum = (cents: number[]) => cents.reduce((all, one) => all + one, 0)

/** The year beside the one before; null with too few finished months in both. */
export function yearBeside(
  totals: MonthlyTotals,
  categories: Pick<Category, 'id' | 'name' | 'kind'>[],
  year: number,
): YearBeside | null {
  const before = year - 1
  const finished = flowsFrom(totals).months.filter((month) => !month.current)
  /** Its month of the year, like "-03-01". */
  const place = (start: string) => start.slice(4)
  const placesIn = (one: number) =>
    new Set(finished.filter(({ start }) => yearIn(start) === one).map(({ start }) => place(start)))
  const [mine, theirs] = [placesIn(year), placesIn(before)]
  const shared = [...mine].filter((one) => theirs.has(one))
  if (shared.length < LEAST_MONTHS) return null

  const startsIn = (one: number) => new Set(shared.map((month) => `${one}${month}`))
  const flows = (one: number) => finished.filter(({ start }) => startsIn(one).has(start))
  const spent = (one: number) =>
    spentBy(
      totals.months.filter(({ start }) => startsIn(one).has(start)),
      categories,
    )
  const earlier = new Map(spent(before).map(({ categoryId, cents }) => [categoryId, cents]))
  const changed = spent(year)
    .map(({ categoryId, name, cents }) => ({
      ...{ categoryId: categoryId!, name },
      ...{ nowCents: cents, beforeCents: earlier.get(categoryId) ?? 0 },
    }))
    .filter((one) => Math.abs(moveOf(one)) >= LEAST_MOVE_CENTS * shared.length)
    .sort((a, b) => Math.abs(moveOf(b)) - Math.abs(moveOf(a)))
    .slice(0, MOST_LISTED)
  const both = (of: (month: ReturnType<typeof flows>[number]) => number) => ({
    now: sum(flows(year).map(of)),
    before: sum(flows(before).map(of)),
  })
  return {
    ...{ year, before, months: shared.length, changed },
    inCents: both((month) => month.incomeCents),
    outCents: both((month) => month.spentCents),
  }
}
