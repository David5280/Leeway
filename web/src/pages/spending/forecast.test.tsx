// Where this period lands: each budget's landing (forecast.ts), the
// drill-down behind it, and the card on This month that shows them, with
// spending day by day under it (Landing.tsx; planPace.test.tsx for the plan's).

import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Budget, CategoryBudget } from '../../api/client'
import { forecastDrill } from '../../lib/drills/forecast'
import { budgetFor, category } from '../../test/fake'
import { NO_PACE, renderSpending, serveSpending } from '../../test/spending'
import { categoryForecasts, forecastInsight, type CategoryForecast } from './forecast'

const money = (cents: number) => `$${cents / 100}`

/** A budget whose categories are these rows, totals as given. */
function budgetOf(rows: Partial<CategoryBudget>[], totals: Partial<Budget['totals']> = {}): Budget {
  const base = budgetFor([category('Base', { budgetCents: 100 })], [])
  const template = base.categories[0]!
  return {
    ...base,
    totals: { ...base.totals, ...totals },
    categories: rows.map((row, index) => ({
      ...template,
      categoryId: `cat-${index}`,
      pace: 'on',
      ...row,
    })),
  }
}

/** A budgeted category: `spent` so far, landing at `projected`, against `budget` (dollars). */
const row = (name: string, spent: number, projected: number, budget: number | null) => ({
  name,
  spentCents: spent * 100,
  projectedCents: projected * 100,
  budgetCents: budget === null ? null : budget * 100,
})

const names = (list: CategoryForecast[]) => list.map((one) => one.row.name)

describe('categoryForecasts', () => {
  it('lists budgeted spending, those landing furthest past their budget first', () => {
    const list = categoryForecasts(
      budgetOf([
        row('Groceries', 300, 650, 600),
        row('Dining', 200, 400, 200),
        row('Fun', 10, 40, 100),
        row('Gifts', 50, 50, null),
        { ...row('Pay', 0, 0, 100), kind: 'income' },
      ]),
    )
    expect(names(list)).toEqual(['Dining', 'Groceries', 'Fun'])
    expect(list.map((one) => one.overCents)).toEqual([20000, 5000, 0])
  })

  it('lands a fixed category on its budget, or on what it already spent if more', () => {
    const list = categoryForecasts(
      budgetOf([
        { ...row('Rent', 0, 0, 1500), pace: null },
        { ...row('Phone', 90, 90, 80), pace: null },
      ]),
    )
    expect(list.map((one) => [one.row.name, one.landsCents])).toEqual([
      ['Phone', 9000],
      ['Rent', 150000],
    ])
  })

  it('keeps a $0 budget and one carried below zero, as the budget totals count them', () => {
    const list = categoryForecasts(budgetOf([row('Fun', 10, 40, 100), row('Gifts', 30, 30, 0)]))
    expect(list.map((one) => [one.row.name, one.overCents])).toEqual([
      ['Gifts', 3000],
      ['Fun', 0],
    ])
    const [carried] = categoryForecasts(budgetOf([row('Dining', 20, 20, -50)]))
    expect(carried!.overCents).toBe(7000)
  })

  it('never lands below what is spent, and puts equal shares in name order', () => {
    const list = categoryForecasts(budgetOf([row('B', 50, 20, 100), row('A', 50, 50, 100)]))
    expect(list.map((one) => [one.row.name, one.landsCents])).toEqual([
      ['A', 5000],
      ['B', 5000],
    ])
  })
})

describe('forecastInsight', () => {
  const insight = (...rows: Partial<CategoryBudget>[]) =>
    forecastInsight(categoryForecasts(budgetOf(rows)), money)

  it('names one budget landing past, or how many and where most of it is', () => {
    expect(insight(row('Dining', 100, 250, 200))).toBe('Dining lands $50 past its budget.')
    expect(insight(row('Dining', 100, 300, 100), row('Groceries', 300, 1000, 600))).toBe(
      '2 budgets land $600 past them, the most in Groceries.',
    )
  })

  it('says when every budget lands inside, or there is none', () => {
    expect(insight(row('Fun', 10, 40, 100))).toBe('Every budget lands inside at this pace.')
    expect(insight()).toBe('No category has a budget to measure against yet.')
  })
})

describe('forecastDrill', () => {
  it('adds the rest at your pace to what is spent, each budget listed', () => {
    const budget = budgetOf([row('Dining', 100, 300, 200)], {
      budgetedCents: 20000,
      budgetedSpentCents: 10000,
      projectedBudgetedCents: 30000,
    })
    const drill = forecastDrill(budget, categoryForecasts(budget), money)
    expect(drill.figure).toEqual({ cents: 30000, tone: 'warn' })
    expect(drill.math.terms.map((term) => term.value)).toEqual([{ cents: 10000 }, { cents: 20000 }])
    expect(drill.items!.rows[0]!.detail).toBe('Lands near $300 of $200')
    // Every budget is on the same page as the card, so the sheet leads nowhere else.
    expect(drill.more).toBeUndefined()
  })
})

/** This month on this budget for every period, with this pace. */
function renderMonth(budget: Budget, route = '/spending', pace: object = NO_PACE) {
  serveSpending([category('Base', { budgetCents: 100 })], {
    get_budget: () => budget,
    get_spending_pace: () => pace,
  })
  return renderSpending(route)
}

/** A pace following one category, Dining, $90 in by day 2 against $400. */
const DINING_PACE = {
  ...NO_PACE,
  categoryIds: ['cat-0'],
  budgetCents: 40000,
  cumulative: [
    { date: '2026-11-01', cents: 3000 },
    { date: '2026-11-02', cents: 9000 },
  ],
  projectedCents: 45000,
}

describe('where this period lands, on This month', () => {
  it('leads with where the budgets land, over and by how much, with the pace drawn under it', async () => {
    const budget = budgetOf([row('Dining', 100, 300, 200), row('Fun', 10, 40, 100)], {
      budgetedCents: 30000,
      budgetedSpentCents: 11000,
      projectedBudgetedCents: 34000,
    })
    renderMonth(budget, '/spending', DINING_PACE)
    const lead = await screen.findByRole('button', { name: /Your budgets land near/ })
    expect(lead).toHaveTextContent('Where this month lands')
    expect(lead).toHaveTextContent('Of $300 budgeted, $40 over. Dining lands $100 past its budget.')
    expect(await screen.findByText('Flexible spending, day by day: Dining')).toBeInTheDocument()
    // One card for where the period lands: the pace has no card of its own beside it.
    expect(screen.queryByRole('region', { name: 'Spending pace' })).not.toBeInTheDocument()
  })

  it('shows budgets landing inside as to spare, with no chart while no category follows pace', async () => {
    renderMonth(
      budgetOf([row('Fun', 10, 40, 100)], {
        budgetedCents: 10000,
        budgetedSpentCents: 1000,
        projectedBudgetedCents: 4000,
      }),
    )
    const lead = await screen.findByRole('button', { name: /Your budgets land near/ })
    expect(lead).toHaveTextContent('Of $100 budgeted, $60 to spare.')
    expect(screen.queryByText(/Flexible spending, day by day/)).not.toBeInTheDocument()
  })

  it('shows the pace card alone before any category has a budget', async () => {
    renderMonth(budgetOf([row('Gifts', 50, 50, null)]))
    expect(await screen.findByRole('region', { name: 'Spending pace' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Your budgets land near/ })).not.toBeInTheDocument()
  })

  it('looks back with the pace card, as a past period has nothing left to land', async () => {
    renderMonth(budgetOf([row('Fun', 10, 40, 100)]), '/spending?period=-1')
    expect(await screen.findByRole('region', { name: 'Spending pace' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Your budgets land near/ })).not.toBeInTheDocument()
  })
})
