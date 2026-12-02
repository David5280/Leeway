// Essentials and fun money for one paycheck, from the budgets: each flexible
// budget's share less any bill filed under it, essential categories to
// essentials and the rest to fun money. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import type { Category } from '../src/domain/categories.js'
import { splitSpending, type SpendingInputs } from '../src/domain/playbook/splitSpending.js'
import { convertCadence } from '../src/lib/periods.js'

/** A flexible monthly budget of that much. */
const budget = (id: string, budgetCents: number | null, fields: Partial<Category> = {}) =>
  ({
    id,
    kind: 'expense',
    budgetCents,
    budgetCadence: 'month',
    trackPace: true,
    ...fields,
  }) as Category

const perPaycheck = (cents: number) => convertCadence(cents, 'month', 'biweek')

const INPUTS: SpendingInputs = {
  categories: [
    budget('groceries', 40_000),
    budget('home', 30_000),
    budget('dining', 20_000),
    budget('fun', 10_000),
    budget('rent', 150_000, { trackPace: false }),
    budget('pay', 50_000, { kind: 'income' }),
    budget('gifts', null),
  ],
  bills: [
    { categoryId: 'home', monthlyCents: 9_000 },
    { categoryId: 'home', monthlyCents: 1_000 },
    { categoryId: null, monthlyCents: 5_000 },
    { categoryId: 'fun', monthlyCents: 15_000 },
  ],
  essentialIds: new Set(['groceries', 'home', 'rent']),
  payCadence: 'biweek',
  everydayCents: 99_000,
}

describe('splitSpending', () => {
  it('sorts flexible budgets into essentials and fun money, bills taken off', () => {
    expect(splitSpending(INPUTS)).toEqual({
      essentialsCents: perPaycheck(40_000) + perPaycheck(30_000) - perPaycheck(10_000),
      funCents: perPaycheck(20_000),
      funCategoryIds: ['dining', 'fun'],
      fromBudgets: true,
    })
  })

  it('counts every budget as essential when nothing is picked or found', () => {
    expect(splitSpending({ ...INPUTS, essentialIds: null })).toMatchObject({
      funCents: 0,
      funCategoryIds: [],
    })
  })

  it('uses usual spending without budgets, and nothing without a history either', () => {
    const none = { ...INPUTS, categories: [budget('gifts', null)] }
    expect(splitSpending(none)).toEqual({
      essentialsCents: 99_000,
      funCents: 0,
      funCategoryIds: [],
      fromBudgets: false,
    })
    expect(splitSpending({ ...none, everydayCents: null })).toBeNull()
  })
})
