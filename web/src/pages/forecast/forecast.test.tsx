// Forecast: where each budget lands (forecast.ts), the bills still due this
// period, the drill-down behind the lead, and the Spending section that shows
// them.

import { screen, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Bill, Budget, CategoryBudget } from '../../api/client'
import { addDays } from '../../lib/dates'
import { forecastDrill } from '../../lib/drills/forecast'
import { budgetFor, category, fakeServer, renderSignedIn } from '../../test/fake'
import { NO_BILLS } from '../../test/spending'
import { ForecastPage } from '../Forecast'
import {
  billsDue,
  categoryForecasts,
  forecastBar,
  forecastInsight,
  type CategoryForecast,
} from './forecast'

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

describe('forecastBar', () => {
  it('measures spent, still to come and the budget against the larger end', () => {
    const [over] = categoryForecasts(budgetOf([row('Dining', 100, 400, 200)]))
    expect(forecastBar(over!)).toEqual({ spent: 25, toCome: 75, budget: 50 })
    const [under] = categoryForecasts(budgetOf([row('Fun', 10, 40, 100)]))
    expect(forecastBar(under!)).toEqual({ spent: 10, toCome: 30, budget: 100 })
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

/** A bill due on `due`, `status` and cadence as given. */
function bill(
  name: string,
  due: string,
  status: Bill['status'] = 'upcoming',
  cadence: Bill['cadence'] = 'month',
): Bill {
  return {
    id: `bill-${name.toLowerCase()}`,
    name,
    kind: 'bill',
    amountCents: 5000,
    cadence,
    anchorDate: due,
    matchPattern: null,
    categoryId: null,
    autopay: false,
    reads: 'bank_text',
    accountId: null,
    lastPaidDate: null,
    lastPaidCents: null,
    nextDueDate: due,
    daysUntilDue: 3,
    status,
    monthlyCents: 5000,
  } as Bill
}

describe('billsDue', () => {
  it('keeps bills next due by the end, overdue or last paid, soonest first', () => {
    const due = billsDue(
      [
        bill('Water', '2026-11-28'),
        bill('Power', '2026-11-20', 'overdue'),
        bill('Phone', '2026-11-28'),
        bill('Rent', '2026-12-01'),
        bill('Gym', '2026-11-25', 'paid'),
      ],
      '2026-11-30',
    )
    expect(due.map((one) => one.bill.name)).toEqual(['Power', 'Gym', 'Phone', 'Water'])
  })

  it('counts a weekly bill each time it falls due before the end', () => {
    const [weekly] = billsDue([bill('Lessons', '2026-11-10', 'upcoming', 'week')], '2026-11-30')
    expect(weekly!.dates).toEqual(['2026-11-10', '2026-11-17', '2026-11-24'])
    expect(weekly!.cents).toBe(15000)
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
    expect(drill.more).toEqual({ to: '/spending/budgets', label: 'Open budgets' })
  })
})

/** The Forecast section on this budget, with these bills. */
function renderPage(budget: Budget, bills: Bill[] = []) {
  fakeServer({
    get_budget: () => budget,
    list_bills: () => ({ ...NO_BILLS, bills }),
  })
  return renderSignedIn(
    <Routes>
      <Route path="*" element={<ForecastPage />} />
    </Routes>,
    { route: '/spending/forecast' },
  )
}

describe('the Forecast section', () => {
  it('leads with where the budgets land, then each budget, then the bills still due', async () => {
    const budget = budgetOf([row('Dining', 100, 300, 200), row('Fun', 10, 40, 100)], {
      budgetedCents: 30000,
      budgetedSpentCents: 11000,
      projectedBudgetedCents: 34000,
    })
    renderPage(budget, [bill('Phone', budget.period.end), bill('Rent', '2099-01-01')])
    const lead = await screen.findByRole('button', { name: /Your budgets land near/ })
    expect(lead).toHaveTextContent('Of $300 budgeted, $40 over. Dining lands $100 past its budget.')
    const rows = within(screen.getByRole('region', { name: "Each budget's forecast" }))
    expect(rows.getAllByRole('link').map((link) => link.textContent)).toEqual([
      expect.stringMatching(/Dining\$100 past its budget\$300of \$200/),
      expect.stringMatching(/Fun\$60 to spare\$40of \$100/),
    ])
    const ahead = within(screen.getByRole('region', { name: 'Bills before the period ends' }))
    expect(ahead.getByText(/still to pay across 1 payment\./)).toBeInTheDocument()
    expect(ahead.getByRole('link', { name: /Phone/ })).toHaveAttribute(
      'href',
      '/spending/bills?bill=bill-phone',
    )
  })

  it('shows budgets landing inside as to spare, and every bill paid', async () => {
    renderPage(
      budgetOf([row('Fun', 10, 40, 100)], {
        budgetedCents: 10000,
        budgetedSpentCents: 1000,
        projectedBudgetedCents: 4000,
      }),
      [bill('Overdue power', '2026-11-01', 'overdue')],
    )
    const lead = await screen.findByRole('button', { name: /Your budgets land near/ })
    expect(lead).toHaveTextContent('Of $100 budgeted, $60 to spare.')
    expect(screen.getByText(/Overdue since/)).toHaveClass('over')
  })

  it('counts each payment of a bill due again before the end', async () => {
    const budget = budgetOf([row('Fun', 10, 40, 100)])
    const start = addDays(budget.period.end, -14)
    renderPage(budget, [bill('Lessons', start, 'upcoming', 'week')])
    const region = await screen.findByRole('region', { name: 'Bills before the period ends' })
    expect(region).toHaveTextContent('$150 still to pay across 3 payments.')
    expect(within(region).getByRole('link', { name: /Lessons/ })).toHaveTextContent(
      /then 2 more\$150\.00/,
    )
  })

  it('says no bill is left, and where to set a budget before there is one', async () => {
    renderPage(budgetOf([row('Gifts', 50, 50, null)]))
    expect(await screen.findByText('Nothing to forecast yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set budgets' })).toHaveAttribute(
      'href',
      '/spending/budgets',
    )
    expect(
      await screen.findByText('No bill is left to pay before the period ends.'),
    ).toBeInTheDocument()
  })
})
