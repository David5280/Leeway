// A year of money as one picture: what came in, where it went, and what was
// kept, from the months every other screen counts (lib/flows.ts). Pure.

import type { Category } from '../../api/client'
import { flowsFrom, type FlowMonth, type MonthlyTotals } from '../../lib/flows'

/** One place the year's money went. */
export interface YearPart {
  /** Null for everything too small to name, and what was never sorted. */
  categoryId: string | null
  name: string
  cents: number
}

export interface YearMoney {
  year: number
  /** The whole months it counts, the running one too, first to last. */
  months: FlowMonth[]
  inCents: number
  outCents: number
  /** Below zero when more went out than came in. */
  keptCents: number
  /** Where it went, the most first, the rest last. */
  parts: YearPart[]
}

/** Named parts; the rest go together, so each is wide enough to see. */
const NAMED = 7

export const yearIn = (date: string): number => Number(date.slice(0, 4))

/** What each spending category came to over these months, money back taken off, the most first. */
function spentBy(
  totals: MonthlyTotals['months'],
  categories: Pick<Category, 'id' | 'name' | 'kind'>[],
): YearPart[] {
  const sums = new Map<string | null, number>()
  for (const { categoryId, amountCents } of totals.flatMap((month) => month.categories))
    sums.set(categoryId, (sums.get(categoryId) ?? 0) + amountCents)
  return categories
    .filter(({ kind }) => kind === 'expense')
    .map(({ id, name }) => ({ categoryId: id, name, cents: sums.get(id) ?? 0 }))
    .filter(({ cents }) => cents > 0)
    .sort((a, b) => b.cents - a.cents)
}

/** One year of these months; null when none of it is known, or no money moved. */
export function yearOf(
  totals: MonthlyTotals,
  categories: Pick<Category, 'id' | 'name' | 'kind'>[],
  year: number,
): YearMoney | null {
  const months = flowsFrom(totals).months.filter((month) => yearIn(month.start) === year)
  if (months.length === 0) return null
  const sum = (of: (month: FlowMonth) => number) => months.reduce((all, one) => all + of(one), 0)
  const [inCents, outCents] = [sum((one) => one.incomeCents), sum((one) => one.spentCents)]
  if (inCents === 0 && outCents === 0) return null
  const counted = new Set(months.map((month) => month.start))
  const spent = spentBy(
    totals.months.filter((month) => counted.has(month.start)),
    categories,
  )
  const named = spent.slice(0, NAMED)
  const restCents = outCents - named.reduce((all, part) => all + part.cents, 0)
  const rest = { categoryId: null, name: 'Everything else', cents: restCents }
  return {
    year,
    months,
    inCents,
    outCents,
    keptCents: inCents - outCents,
    parts: restCents > 0 ? [...named, rest] : named,
  }
}

/** The years there is anything to show of, the latest first. */
export const yearsKnown = (totals: MonthlyTotals): number[] =>
  [...new Set(flowsFrom(totals).months.map((month) => yearIn(month.start)))].sort((a, b) => b - a)

/** The month of the year still open as the last one: a new year has little to show until it is past. */
const NEW_YEAR_MONTHS = 1

/** The year to open on: this one, or the one just over while the new one has barely begun. */
export function yearToOpen(years: number[], today: string): number | null {
  const [latest, before] = years
  const barelyBegun = latest === yearIn(today) && Number(today.slice(5, 7)) <= NEW_YEAR_MONTHS
  return (barelyBegun ? before : undefined) ?? latest ?? null
}

/** From this day in December until the end of January, the year is worth looking back on. */
const LAST_DAYS_FROM = '12-15'

/** The year to look back on around New Year; null in the rest of it. */
export function yearTurning(today: string): number | null {
  const day = today.slice(5)
  if (day >= LAST_DAYS_FROM) return yearIn(today)
  return day.startsWith('01-') ? yearIn(today) - 1 : null
}

/** The finished months that kept the most and the least; null with fewer than two to compare. */
export function bestAndWorst(months: FlowMonth[]): { best: FlowMonth; worst: FlowMonth } | null {
  const whole = months.filter((month) => !month.current)
  if (whole.length < 2) return null
  const ranked = [...whole].sort((a, b) => b.keptCents - a.keptCents)
  return { best: ranked[0]!, worst: ranked.at(-1)! }
}

/** A band of the river: its height where it leaves and where it lands. */
export interface Band {
  /** Its top where the money came in, and its thickness all the way. */
  from: number
  thick: number
  /** Its top where it lands, in the middle of the row that names it. */
  to: number
  /** The height of that row. */
  row: number
}

/**
 * The bands one after another, `height` pixels thick in all where they leave.
 * Each lands in a row at least `least` tall, so the thinnest still has a name
 * and a place to press.
 */
export function bandsOf(cents: number[], height: number, least: number): Band[] {
  const total = cents.reduce((sum, one) => sum + one, 0)
  const thicks = cents.map((one) => (one / total) * height)
  const rows = thicks.map((thick) => Math.max(least, thick))
  const across = rows.reduce((sum, row) => sum + row, 0)
  // Where they leave, the bands stand together in the middle of the rows they reach.
  let from = (across - height) / 2
  let top = 0
  return thicks.map((thick, index) => {
    const row = rows[index]!
    const band = { from, thick, to: top + (row - thick) / 2, row }
    from += thick
    top += row
    return band
  })
}
