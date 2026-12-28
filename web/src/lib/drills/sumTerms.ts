// The first line of a drill-down's math when it adds up a list: the biggest by
// name, then how many more there are, since the sheet lists every one of them
// under the math. Pure.

import type { MathTerm } from '../drill'

/** How many are named one by one. */
const NAMED = 4

/** The list added up, the biggest first; just `none` when there is nothing in it. */
export function sumTerms(list: { label: string; cents: number }[], none: string): MathTerm[] {
  if (list.length === 0) return [{ label: none, value: { cents: 0 } }]
  // One more takes no more room by name than as a count.
  const named = list.length === NAMED + 1 ? list : list.slice(0, NAMED)
  const terms = named.map(({ label, cents }, index): MathTerm => ({
    label,
    value: { cents },
    ...(index > 0 && { op: 'plus' }),
  }))
  const more = list.slice(named.length)
  if (more.length === 0) return terms
  const cents = more.reduce((sum, one) => sum + one.cents, 0)
  return [...terms, { label: `the ${more.length} more listed below`, value: { cents }, op: 'plus' }]
}
