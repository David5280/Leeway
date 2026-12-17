// What spending usually comes to in a period (usualSpending.ts): the one
// reading the Spending page and the Home shortcut share.

import { describe, expect, it } from 'vitest'
import { againstUsual } from './usualSpending'

/** Periods as get_trends returns them, oldest first, this one last, with what each spent. */
const trends = (...spent: number[]) =>
  spent.map((spentCents, index) => ({
    offset: index - spent.length + 1,
    start: `2026-${String(index + 6).padStart(2, '0')}-01`,
    end: `2026-${String(index + 6).padStart(2, '0')}-28`,
    spentCents,
    budgetedSpentCents: spentCents,
    incomeCents: 0,
    categories: [],
  }))

describe('againstUsual', () => {
  it('sets the period beside the average of the periods before it', () => {
    expect(againstUsual(trends(40000, 60000, 30000), 0)).toEqual({
      spentCents: 30000,
      usualCents: 50000,
    })
    expect(againstUsual(trends(40000, 60000, 30000), -1)).toEqual({
      spentCents: 60000,
      usualCents: 40000,
    })
  })

  it('has nothing to say of the oldest period drawn, or one not drawn', () => {
    expect(againstUsual(trends(40000, 60000), -1)).toBeNull()
    expect(againstUsual(trends(40000, 60000), -7)).toBeNull()
  })

  it('leaves out periods with nothing spent, from before the bank history', () => {
    expect(againstUsual(trends(0, 0, 60000, 30000), 0)).toEqual({
      spentCents: 30000,
      usualCents: 60000,
    })
    expect(againstUsual(trends(0, 30000), 0)).toBeNull()
  })
})
