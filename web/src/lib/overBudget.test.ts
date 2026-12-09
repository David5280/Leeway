// What took the budget over: spending in budgets and with none, the
// categories past their own budget, and the biggest spending with no budget.

import { describe, expect, it } from 'vitest'
import { budgetFor, category } from '../test/fake'
import { overBudget } from './overBudget'

const food = category('Food', { budgetCents: 10000 })
const fun = category('Fun', { budgetCents: 5000 })
const home = category('Home', { budgetCents: 20000 })
const insurance = category('Insurance')
const alcohol = category('Alcohol')
const gifts = category('Gifts')
const coffee = category('Coffee')
const pay = category('Pay', { kind: 'income' })

describe('overBudget', () => {
  it('splits spending into budgets and none, naming the biggest of each first', () => {
    const budget = budgetFor(
      [food, fun, home, pay, insurance, alcohol, gifts, coffee],
      [
        { categoryId: food.id, amountCents: 12000 },
        { categoryId: fun.id, amountCents: 9000 },
        { categoryId: home.id, amountCents: 1000 },
        { categoryId: insurance.id, amountCents: 30000 },
        { categoryId: alcohol.id, amountCents: 5000 },
        { categoryId: gifts.id, amountCents: 8000 },
        { categoryId: coffee.id, amountCents: 2000 },
        // Money in is never spending, and a category with nothing spent is never named.
        { categoryId: pay.id, amountCents: -300000 },
      ],
    )
    expect(overBudget(budget)).toEqual({
      budgetedCents: 35000,
      inBudgetsCents: 22000,
      noBudgetCents: 45000,
      overCategories: [
        { name: 'Fun', cents: 4000 },
        { name: 'Food', cents: 2000 },
      ],
      // Three at most, largest first: Coffee's $20 is left out.
      topNoBudget: [
        { name: 'Insurance', cents: 30000 },
        { name: 'Gifts', cents: 8000 },
        { name: 'Alcohol', cents: 5000 },
      ],
    })
  })

  it('never names a bills category as spending with no budget', () => {
    const budget = budgetFor([food, insurance], [{ categoryId: insurance.id, amountCents: 30000 }])
    const categories = budget.categories.map((row) =>
      row.categoryId === insurance.id ? { ...row, status: 'bills' as const } : row,
    )
    expect(overBudget({ ...budget, categories }).topNoBudget).toEqual([])
  })

  it('counts spending not sorted yet as spending with no budget', () => {
    const budget = budgetFor(
      [food],
      [
        { categoryId: food.id, amountCents: 11000 },
        { categoryId: null, amountCents: 4500 },
      ],
    )
    const over = overBudget(budget)
    expect(over.noBudgetCents).toBe(4500)
    expect(over.topNoBudget).toEqual([{ name: 'Not sorted yet', cents: 4500 }])
  })
})
