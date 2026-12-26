// The Transactions screen's filters, and grouping the list by day.

import { addDays, addMonths } from '../../../../server/src/lib/dates'
import type { Transaction } from '../../api/client'
import { isoDaysAgo } from '../../lib/dates'
import { monthYear } from '../../lib/format'

/** One calendar month, as "2026-10". */
export type Month = `${number}-${number}`

export type Range = 'period' | '30' | 'all' | Month

export const RANGES = [
  { value: 'period', label: 'This period' },
  { value: '30', label: 'Last 30 days' },
  { value: 'all', label: 'All' },
] as const

const isMonth = (value: string | null): value is Month =>
  value !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)

/** The month a day is in, as a range. */
export const monthOf = (day: string): Month => day.slice(0, 7) as Month

/** The first day of the month a range is; null for one that is no single month. */
export const monthPicked = (range: Range): string | null => (isMonth(range) ? `${range}-01` : null)

/** The range named in the address (?range=), or "This period" for none or one not known. */
export function parseRange(value: string | null): Range {
  if (isMonth(value)) return value
  return RANGES.find((range) => range.value === value)?.value ?? 'period'
}

/** A range as its chip says it. */
export function rangeLabel(range: Range, locale: string): string {
  const month = monthPicked(range)
  return month ? monthYear(month, locale) : RANGES.find((one) => one.value === range)!.label
}

/** A range as written in the address: nothing for "This period", the default. */
export function rangeParam(range: Range): string | null {
  return range === 'period' ? null : range
}

/** The days a range covers, both ends included; an open end is left out. */
export function rangeDays(
  range: Range,
  periodStart: string | undefined,
  timeZone: string,
  now = Date.now(),
): { start?: string; end?: string } {
  const month = monthPicked(range)
  if (month) return { start: month, end: addDays(addMonths(month, 1), -1) }
  if (range === 'period') return { start: periodStart }
  return range === '30' ? { start: isoDaysAgo(30, timeZone, now) } : {}
}

/** Groups newest-first transactions by day, keeping the order. */
export function groupByDay(transactions: Transaction[]): [string, Transaction[]][] {
  const groups: [string, Transaction[]][] = []
  for (const tx of transactions) {
    const last = groups[groups.length - 1]
    if (last && last[0] === tx.date) last[1].push(tx)
    else groups.push([tx.date, [tx]])
  }
  return groups
}
