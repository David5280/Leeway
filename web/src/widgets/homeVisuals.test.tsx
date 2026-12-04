// Home's pictures: the two limits beside the lead figure (LeewaySources.tsx)
// and the small picture at the foot of each tab card (TabVisuals.tsx).

import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpendingPace } from '../api/client'
import { budgetFor, category, fakeServer, heldToCash, renderSignedIn } from '../test/fake'
import { cashFlow, goal } from '../test/planning'
import { worthPoint } from '../test/worth'
import { LeewayWidget } from './Leeway'
import { LeewaySources, leewayLimits } from './LeewaySources'
import { CashToPaydayCard, NetWorthCard, SpendingPaceCard, TopGoalCard } from './TabCards'
import { periodElapsed, shareOf } from './TabVisuals'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const groceries = category('Groceries', { budgetCents: 80000 })

/** $800 budgeted, $200 spent: $600 left, with `cash` in checking and nothing due. */
const budgetWith = (cash: number) =>
  heldToCash(budgetFor([groceries], [{ categoryId: groceries.id, amountCents: 20000 }]), cash)

/** The card by its name, once its figure has loaded. */
const card = (name: string) =>
  waitFor(() => {
    const region = screen.getByRole('region', { name })
    within(region).getByRole('link')
    return region
  })

/** A bar's fill, as a share of its track. */
const filled = (bar: HTMLElement) => (bar.firstElementChild as HTMLElement).style.width

/** 30 days, $800 followed, spending through day `day`, $340 so far. */
function pace(day: number, projectedCents = 70000): SpendingPace {
  const cumulative = Array.from({ length: day }, (_, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    cents: i === day - 1 ? 34000 : 0,
  }))
  return {
    start: '2026-11-01',
    end: '2026-11-30',
    days: 30,
    categoryIds: [groceries.id],
    budgetCents: 80000,
    cumulative,
    projectedCents,
  }
}

describe('shareOf and periodElapsed', () => {
  it('gives a share in percent, and none of nothing', () => {
    expect(shareOf(25, 200)).toBe(12.5)
    expect(shareOf(5, 0)).toBe(0)
  })

  it('counts the days so far over the period, never past its end', () => {
    expect(periodElapsed(pace(15))).toBe(50)
    expect(periodElapsed({ ...pace(30), days: 28 })).toBe(100)
  })
})

describe('what sets your leeway', () => {
  it('draws both limits on one scale, the lesser named as setting it', () => {
    renderSignedIn(<LeewaySources spendable={budgetWith(500_000).spendable} />)
    const list = screen.getByRole('list', { name: 'What sets your leeway' })
    const [budget, cash] = within(list).getAllByRole('listitem')
    expect(budget).toHaveTextContent('Left in budgets sets your leeway$600')
    expect(budget).toHaveClass('sets')
    expect(cash).toHaveTextContent('Safe in checking$5,000')
    expect(cash).not.toHaveClass('sets')
    // $600 against the larger $5,000.
    expect(filled(within(budget!).getByRole('progressbar'))).toBe('12%')
    expect(filled(within(cash!).getByRole('progressbar'))).toBe('100%')
  })

  it('names the cash when checking holds less than the budgets', () => {
    renderSignedIn(<LeewaySources spendable={budgetWith(17_800).spendable} />)
    expect(screen.getAllByRole('listitem')[1]).toHaveClass('sets')
  })

  it('draws nothing without two limits to compare', () => {
    const spendable = budgetWith(500_000).spendable!
    expect(leewayLimits(null)).toBeNull()
    expect(leewayLimits({ ...spendable, cashKnown: false })).toBeNull()
    expect(leewayLimits({ ...spendable, budgetLeftCents: null })).toBeNull()
    // Overspent: the figure says so in red on its own.
    expect(leewayLimits({ ...spendable, budgetLeftCents: -100 })).toBeNull()
    const { container } = renderSignedIn(<LeewaySources spendable={undefined} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('sits beside the figure on Home', () => {
    renderSignedIn(<LeewayWidget budget={budgetWith(500_000)} />)
    const region = screen.getByRole('region', { name: 'Your leeway' })
    within(region).getByRole('list', { name: 'What sets your leeway' })
  })
})

describe('the tab cards’ pictures', () => {
  it('shows how much of the cash in checking the bills take, red when they run past it', async () => {
    fakeServer({ get_cash_flow: () => cashFlow({ cashCents: 400_000, billsDueCents: 100_000 }) })
    renderSignedIn(<CashToPaydayCard />)
    const region = await card('Cash to payday')
    const bar = within(region).getByRole('progressbar', {
      name: 'Bills $1,000 of $4,000 in checking',
    })
    expect(filled(bar)).toBe('25%')
    expect(region).toHaveTextContent('of $4,000 in checking')
  })

  it('draws the shortfall in red', async () => {
    fakeServer({
      get_cash_flow: () =>
        cashFlow({ cashCents: 50_000, billsDueCents: 80_000, shortfallCents: 30_000 }),
    })
    renderSignedIn(<CashToPaydayCard />)
    const bar = within(await card('Cash to payday')).getByRole('progressbar')
    expect((bar.firstElementChild as HTMLElement).style.background).toBe('var(--over-fill)')
  })

  it('draws no cash bar while the balance is unknown', async () => {
    fakeServer({ get_cash_flow: () => cashFlow({ cashKnown: false }) })
    renderSignedIn(<CashToPaydayCard />)
    expect(within(await card('Cash to payday')).queryByRole('progressbar')).toBeNull()
  })

  it('marks how far through the period today is against the budget used', async () => {
    fakeServer({ get_spending_pace: () => pace(15) })
    renderSignedIn(<SpendingPaceCard />)
    const region = await card('Spending pace')
    const bar = within(region).getByRole('progressbar', {
      name: '43% of the budget used, day 15 of 30',
    })
    expect((bar.querySelector('.tick') as HTMLElement).style.left).toBe('50%')
    expect((bar.firstElementChild as HTMLElement).style.background).toBe('var(--accent)')
    expect(region).toHaveTextContent('Day 15 of 30')
  })

  it('draws the pace bar amber when spending is heading over', async () => {
    fakeServer({ get_spending_pace: () => pace(15, 120000) })
    renderSignedIn(<SpendingPaceCard />)
    const bar = within(await card('Spending pace')).getByRole('progressbar')
    expect((bar.firstElementChild as HTMLElement).style.background).toBe('var(--warn-fill)')
  })

  it('shows the top goal’s progress in its own color', async () => {
    const trip = goal({ name: 'Trip', targetCents: 100000, savedCents: 40000, color: '#ff8800' })
    fakeServer({ list_goals: () => [trip] })
    renderSignedIn(<TopGoalCard />)
    const bar = within(await card('Your top goal')).getByRole('progressbar', {
      name: 'Trip: 40% saved',
    })
    expect(filled(bar)).toBe('40%')
    expect((bar.firstElementChild as HTMLElement).style.background).toBe('rgb(255, 136, 0)')
  })

  it('draws net worth across the year', async () => {
    fakeServer({
      get_net_worth: () => ({
        assetsCents: 900000,
        liabilitiesCents: 200000,
        netWorthCents: 700000,
        history: [worthPoint('2026-01-01', 500000), worthPoint('2026-11-17', 700000)],
      }),
    })
    renderSignedIn(<NetWorthCard />)
    within(await card('Net worth')).getByRole('img', { name: 'Net worth over the last year' })
  })
})
