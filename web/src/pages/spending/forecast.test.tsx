// Where this period lands: each budget's landing (forecast.ts), and the card on
// This month that lands spending against the one limit, with each day so far
// under it (Landing.tsx).

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Budget, CategoryBudget } from '../../api/client'
import type { SpendingLimit } from '../../lib/spendingLimit'
import { budgetFor, category } from '../../test/fake'
import { planLimit } from '../../test/limit'
import { NO_PACE, renderSpending, serveSpending } from '../../test/spending'
import { categoryForecasts, forecastInsight, type CategoryForecast } from './forecast'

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
    forecastInsight(categoryForecasts(budgetOf(rows)))

  it('names what is heading past its own budget, the furthest first', () => {
    const past = (name: string, by: number) => row(name, 100, 200 + by, 200)
    expect(insight(past('Dining', 50), row('Fun', 10, 40, 100))).toBe(
      'Dining is heading past its own budget.',
    )
    expect(insight(past('Dining', 50), past('Gas', 90))).toBe(
      'Gas and Dining are heading past their own budgets.',
    )
    expect(insight(past('A', 90), past('B', 80), past('C', 70), past('D', 60))).toBe(
      'A, B and 2 more are heading past their own budgets.',
    )
  })

  it('says nothing when every budget lands inside, or there is none', () => {
    expect(insight(row('Fun', 10, 40, 100))).toBeNull()
    expect(insight()).toBeNull()
  })
})

/** This month on this budget, landing against this limit. */
function renderMonth(
  limit: SpendingLimit | null,
  rows: Partial<CategoryBudget>[] = [],
  route = '/spending',
) {
  const budget = budgetOf(rows.length > 0 ? rows : [row('Fun', 10, 40, 100)])
  serveSpending([category('Base', { budgetCents: 100 })], {
    get_budget: () => budget,
    get_spending_limit: () => limit,
    get_spending_pace: () => NO_PACE,
  })
  return renderSpending(route)
}

/** The landing card, once it is drawn. */
const landing = () => screen.findByRole('region', { name: 'Where your spending lands' })

describe('where this period lands, on This month', () => {
  it('leads with where spending lands against the plan, naming a budget heading past', async () => {
    renderMonth(planLimit([20_000, 30_000], { projectedCents: 72_500 }), [
      row('Dining', 100, 300, 200),
      row('Fun', 10, 40, 100),
    ])
    const card = await landing()
    expect(card).toHaveTextContent('Where this paycheck lands')
    expect(card).toHaveTextContent("At this pace you'll spend near$725")
    expect(card).toHaveTextContent('$125 past your plan. Dining')
    // One card for where the period lands: the pace has no card of its own beside it.
    expect(screen.queryByRole('region', { name: 'Spending pace' })).not.toBeInTheDocument()
  })

  it('says how far inside while the limit covers it, by the budgets before a plan is kept', async () => {
    renderMonth(planLimit([20_000], { by: 'budget', projectedCents: 55_000 }))
    const card = await landing()
    expect(card).toHaveTextContent('Where this month lands')
    expect(card).toHaveTextContent('$50 inside your budgets.')
  })

  it('draws each day so far against the limit, saying which day passed it', async () => {
    renderMonth(planLimit([20_000, 50_000, 75_000, 90_000]))
    const card = await landing()
    expect(card).toHaveTextContent('You went past your plan on Sun, Nov 15.')
    expect(
      within(card).getByRole('img', { name: 'Spending against your plan' }),
    ).toHaveAccessibleDescription(
      '$900 spent by Nov 16 against a $600 plan for Nov 13 to Nov 26, on track for $900.',
    )
  })

  // Five of fourteen days in, a steady pace has spent $214.29.
  it.each([
    [10_000, "You've spent $114 less than a steady pace would by today."],
    [30_000, "You've spent $86 more than a steady pace would by today."],
  ])('compares %i cents so far with a steady pace while some is left', async (cents, words) => {
    renderMonth(planLimit([cents, cents, cents, cents, cents]))
    expect(await landing()).toHaveTextContent(words)
  })

  it('shows the pace card alone with neither a plan nor a budget', async () => {
    renderMonth(null)
    expect(await screen.findByRole('region', { name: 'Spending pace' })).toBeInTheDocument()
    expect(screen.queryByText(/At this pace you'll spend near/)).not.toBeInTheDocument()
  })

  it('looks back with the pace card, as a past period has nothing left to land', async () => {
    renderMonth(planLimit([20_000]), [], '/spending?period=-1')
    expect(await screen.findByRole('region', { name: 'Spending pace' })).toBeInTheDocument()
    expect(screen.queryByText(/At this pace you'll spend near/)).not.toBeInTheDocument()
  })
})
