import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../../api/client'
import { paths, SCREEN_ROUTES } from '../../routes'
import { budgetFor, category, failing, renderSignedIn, type Handlers } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { planServer } from '../../test/planning'
import { totalsOf } from '../../test/transactionTotals'
import { CategoryPage } from './CategoryPage'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const dining = category('Dining', { budgetCents: 10_000 })
const coffee = category('Coffee')
const paycheck = category('Paycheck', { kind: 'income' })
const savings = category('Savings', { kind: 'transfer' })
const ALL = [dining, coffee, paycheck, savings]

async function openCategory(shown: Category = dining, handlers: Handlers = {}, period?: number) {
  const server = planServer({
    get_horizon: () => exampleHorizon(),
    get_spending_lately: () => ({
      today: '2026-11-17',
      by: null,
      categories: [{ categoryId: dining.id, name: 'Dining', job: 'fun', usualCents: null }],
      stretches: [],
    }),
    list_categories: () => ALL,
    list_rules: () => [],
    get_trends: () => [],
    get_budget: () => budgetFor(ALL, [{ categoryId: dining.id, amountCents: 12_000 }]),
    list_transactions: () => ({ transactions: [], total: 0 }),
    get_transaction_totals: () => totalsOf(),
    ...handlers,
  })
  renderSignedIn(
    <Routes>
      <Route path={SCREEN_ROUTES.category} element={<CategoryPage />} />
    </Routes>,
    { route: paths.category(shown.id, period) },
  )
  return server
}

const heading = () => screen.findByRole('heading', { level: 1 })
const less = () => screen.queryByRole('region', { name: 'What if you spent less here?' })

describe('a category', () => {
  it('leads with what it costs a month, what it could grow to and how its budget stands', async () => {
    const server = await openCategory()
    expect(await heading()).toHaveTextContent('You spend about $41 a month on Dining')
    const why = document.querySelector('.hz-why')!
    await waitFor(() => expect(why).toHaveTextContent('Invested instead'))
    expect(why).toHaveTextContent('$20 spent since Nov 1')
    expect(screen.getByText('Its budget: Over by $20.')).toBeInTheDocument()
    expect(server.actions('get_transaction_totals')).toContainEqual({
      categoryId: dining.id,
      start: '2026-11-01',
      end: '2026-11-30',
    })
  })

  it('opens any month of it in Activity', async () => {
    await openCategory()
    await heading()
    fireEvent.change(screen.getByRole('slider', { name: 'The month to look at' }), {
      target: { value: 10 },
    })
    const link = new URL(
      screen.getByRole<HTMLAnchorElement>('link', { name: 'See all of Oct 2026' }).href,
    )
    expect(link.pathname).toBe(paths.activity())
    expect(Object.fromEntries(link.searchParams)).toEqual({
      category: dining.id,
      range: '2026-10',
    })
  })

  it('tries spending less, and says what the money would do instead', async () => {
    await openCategory()
    await heading()
    const slider = await within(less()!).findByRole('slider')
    expect(less()).toHaveTextContent('It usually takes $41 a month.')
    fireEvent.change(slider, { target: { value: 2_000 } })
    expect(less()).toHaveTextContent('$20 less a month goes to your list instead.')
  })

  it('keeps everything that can be changed about it', async () => {
    await openCategory()
    const cards = await screen.findByRole('region', { name: 'Dining, up close' })
    for (const name of ['This period', 'In this category', 'Settings', 'Rollover', 'Rules']) {
      expect(within(cards).getByRole('region', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'All categories' })).toHaveAttribute(
      'href',
      '/spending',
    )
  })
})

describe('other kinds of category', () => {
  it('says nothing of a budget there is none of', async () => {
    await openCategory(coffee)
    expect(await heading()).toHaveTextContent('on Coffee')
    expect(screen.queryByText(/^Its budget/)).toBeNull()
  })

  it('reads income as money in, with nothing to spend less on', async () => {
    const months = totalsOf().months.map((month) => ({
      ...month,
      spentCents: 0,
      incomeCents: 500_000,
    }))
    const averageMonth = { spentCents: 0, incomeCents: 500_000 }
    await openCategory(paycheck, {
      get_transaction_totals: () => totalsOf({ months, averageMonth }),
    })
    expect(await heading()).toHaveTextContent('About $5,000 a month comes in from Paycheck')
    expect(less()).toBeNull()
    expect(screen.queryByRole('region', { name: 'Rollover' })).toBeNull()
  })

  it('adds nothing up for a transfer', async () => {
    const server = await openCategory(savings)
    expect(await heading()).toHaveTextContent('Savings')
    expect(document.querySelector('.hz-why')).toHaveTextContent('Transfers never count')
    expect(server.actions('get_transaction_totals')).toEqual([])
  })
})

describe('looking back, and when something is missing', () => {
  it('names the days of a period that is over, and leaves today’s budget alone', async () => {
    const past = budgetFor(ALL, [])
    const period = { ...past.period, offset: -1, start: '2026-10-01', end: '2026-10-31' }
    await openCategory(dining, { get_budget: () => ({ ...past, period }) }, -1)
    await heading()
    expect(document.querySelector('.hz-why')).toHaveTextContent('spent in October 2026')
    expect(screen.getByText(/^Budgets are today’s/)).toBeInTheDocument()
    expect(less()).toBeNull()
  })

  it('says so when it is gone', async () => {
    await openCategory({ ...dining, id: 'gone' })
    expect(await screen.findByText(/That category is gone/)).toBeInTheDocument()
  })

  it('says why when it could not be added up', async () => {
    await openCategory(dining, { get_transaction_totals: failing('Try again.') })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leeway couldn’t add this up just now. Try again.',
    )
  })
})
