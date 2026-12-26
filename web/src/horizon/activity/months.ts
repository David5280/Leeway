// What the Activity page works out from what a search comes to
// (get_transaction_totals): whether it is money out or in, what it is a
// month, and what the filters are called in a sentence. Pure.

import type { SpendingJob } from '../../../../server/src/domain/spendingDays'
import type { Category, Output } from '../../api/client'
import { monthYear, shortDate } from '../../lib/format'
import { monthPicked, type Range } from '../../pages/transactions/filters'
import { UNCATEGORIZED, type ActivityFilters } from '../../pages/transactions/useActivityFilters'

export type Totals = Output<'get_transaction_totals'>
export type MonthTotal = Totals['months'][number]

/** Which way the money goes, and so which of the two amounts to show. */
export type Way = 'spent' | 'income'

/** Money in when more of it comes in than goes out, as with a search for an employer. */
export function wayOf({ total, months }: Totals): Way {
  const all = [total, ...months]
  const sum = (key: 'spentCents' | 'incomeCents') => all.reduce((sofar, one) => sofar + one[key], 0)
  const cameIn = sum('incomeCents')
  // Refunds alone take spending below zero, and are still about spending.
  return cameIn > 0 && cameIn > sum('spentCents') ? 'income' : 'spent'
}

/** The amount that goes that way. */
export const amountOf = (one: Pick<MonthTotal, 'spentCents' | 'incomeCents'>, way: Way): number =>
  way === 'income' ? one.incomeCents : one.spentCents

/** The days a range covers, as the end of a sentence; `start` is its first day. */
export function whenWords(range: Range, start: string | undefined, locale: string): string {
  const month = monthPicked(range)
  if (month) return `in ${monthYear(month, locale)}`
  if (range === '30') return 'in the last 30 days'
  return start ? `since ${shortDate(start, locale)}` : 'in all'
}

type Narrowed = Pick<ActivityFilters, 'search' | 'categoryId' | 'merchant' | 'tag' | 'accountId'>

/**
 * What the filters narrow to, as the end of a sentence: "on “coffee”", "on
 * Dining with Blue Card". Empty when only the dates do, or nothing at all.
 */
export function aboutWords(
  { search, categoryId, merchant, tag, accountId }: Narrowed,
  { categories, accountName }: { categories: Category[]; accountName: string | undefined },
): string {
  const category = categories.find((one) => one.id === categoryId)?.name
  const parts = [
    search.trim() && `on “${search.trim()}”`,
    merchant && `at ${merchant.name ?? 'this place'}`,
    categoryId === UNCATEGORIZED && 'with no category yet',
    category && `on ${category}`,
    tag && `tagged ${tag}`,
    accountId && `with ${accountName ?? 'this account'}`,
  ]
  return parts.filter(Boolean).join(' ')
}

/**
 * Whether a search is about something the owner chooses to buy: a text, a
 * shop, or a category that is fun. What goes on essentials, or everything on
 * one card, is no money that could simply be invested instead.
 */
export const isChoice = (
  { search, merchant, categoryId }: Narrowed,
  jobOf: (categoryId: string) => SpendingJob | undefined,
): boolean => (categoryId ? jobOf(categoryId) === 'fun' : Boolean(search.trim() || merchant))

/** A month's amount beside the average one; null for the running month, or with no average yet. */
export function againstAverage(month: MonthTotal, average: Totals['averageMonth'], way: Way) {
  if (month.current || !average) return null
  return amountOf(month, way) - amountOf(average, way)
}
