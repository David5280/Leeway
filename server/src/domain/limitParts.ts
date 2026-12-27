// Where everyday spending went, category by category, the most first: the
// parts of the spending limit (spendingLimit.ts) and of a paycheck closed out
// against its plan (playbook/closeOut.ts). Pure.

/** What was spent of the limit in one category; null for what is not sorted yet. */
export interface LimitPart {
  categoryId: string | null
  name: string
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
  names: ReadonlyMap<string, string>,
): LimitPart[] {
  const nameOf = (id: string | null) => (id === null ? undefined : names.get(id)) ?? UNSORTED
  return [...byCategory]
    .filter(([, cents]) => cents !== 0)
    .map(([categoryId, cents]) => ({ categoryId, name: nameOf(categoryId), cents }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
}
