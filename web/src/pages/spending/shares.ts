// Where a period's spending went, as shares of the whole: every category, the
// biggest first, then what still needs one. The shares add up to the whole, so they can be drawn side by side
// in one strip. A category whose refunds outweigh its spending took nothing,
// so it has no share. Pure.

import type { Budget } from '../../api/client'
import { shareText } from '../../lib/money'
import { QUIET } from '../../lib/spendingLimit'

/** One part of the spending: a category, or what is not yet sorted. */
export interface Share {
  key: string
  label: string
  cents: number
  /** A hex color or a theme variable, as categories carry. */
  color: string
  /** Its part of the whole, 0 to 1. */
  part: number
  /** The category it is, to open; absent for the unsorted. */
  categoryId?: string
}

/** The period's spending in shares, biggest category first; empty when nothing went out. */
export function spendingShares(budget: Budget): Share[] {
  const spent = budget.categories
    .filter((row) => row.kind === 'expense' && row.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents)
  const parts: Omit<Share, 'part'>[] = spent.map((row) => ({
    key: row.categoryId,
    label: row.name,
    cents: row.spentCents,
    color: row.color,
    categoryId: row.categoryId,
  }))
  if (budget.totals.uncategorizedCents > 0) {
    parts.push({
      key: 'unsorted',
      label: 'Not sorted yet',
      cents: budget.totals.uncategorizedCents,
      color: QUIET,
    })
  }
  const whole = parts.reduce((sum, part) => sum + part.cents, 0)
  return parts.map((part) => ({ ...part, part: part.cents / whole }))
}

/**
 * The one thing the shares say, in a sentence: how concentrated the spending
 * is. One category over half is named; otherwise the top three together.
 */
export function sharesInsight(shares: Share[]): string {
  const named = shares.filter((share) => share.categoryId !== undefined)
  const top = named[0]
  if (!top) return 'None of it is sorted into a category yet.'
  if (top.part >= 0.5 || named.length === 1) {
    return `${top.label} took ${shareText(top.part)} of it.`
  }
  const three = named.slice(0, 3)
  const together = three.reduce((sum, share) => sum + share.part, 0)
  const names = three.map((share) => share.label)
  const list = names.length === 2 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names[2]}`
  return `${list} took ${shareText(together)} of it.`
}
