// Where everyday spending went, category by category, the most first: the
// parts of the spending limit (spendingLimit.ts) and of a paycheck closed out
// against its plan (playbook/closeOut.ts). Pure.

import type { Category } from './categories.js'

/** What was spent of the limit in one category; null for what is not sorted yet. */
export interface LimitPart {
  categoryId: string | null
  name: string
  /** The category's own color; null for what is not sorted yet. */
  color: string | null
  cents: number
}

/** What spending not filed under a category yet is called. */
export const UNSORTED = 'Not sorted yet'

/**
 * Each category's part, so together they are what was spent. One that got more
 * back than it spent is below zero, and one that came to nothing is left out.
 */
export function partsOf(
  byCategory: ReadonlyMap<string | null, number>,
  categories: ReadonlyMap<string, Pick<Category, 'name' | 'color'>>,
): LimitPart[] {
  const unsorted = { name: UNSORTED, color: null }
  return [...byCategory]
    .filter(([, cents]) => cents !== 0)
    .map(([categoryId, cents]) => {
      const known = categoryId === null ? undefined : categories.get(categoryId)
      const { name, color } = known ?? unsorted
      return { categoryId, name, color, cents }
    })
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
}
