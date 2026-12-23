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
import { coverColor, periodElapsed, shareOf } from './TabVisuals'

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

/** The bars inside `root`, hidden from screen readers so found by their class. */
const bars = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>('.track'))

/** The one bar inside `root`. */
function bar(root: HTMLElement): HTMLElement {
  const [only] = bars(root)
  expect(bars(root)).toHaveLength(1)
  expect(only).toHaveAttribute('aria-hidden', 'true')
  return only!
}

/** A bar's fill, as a share of its track. */
const filled = (track: HTMLElement) => (track.firstElementChild as HTMLElement).style.width

/** A bar's fill color. */
const tone = (track: HTMLElement) => (track.firstElementChild as HTMLElement).style.background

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
    expect(periodElapsed(pace(0))).toBe(0)
  })
})

describe('coverColor', () => {
  it('is red short of a known payday, amber short of an estimated one, the accent otherwise', () => {
    expect(coverColor(cashFlow({ shortfallCents: 100 }))).toBe('var(--over-fill)')
    expect(coverColor(cashFlow({ shortfallCents: 100, paydayEstimate: true }))).toBe(
      'var(--warn-fill)',
    )
    expect(coverColor(cashFlow({ shortfallCents: 0, paydayEstimate: true }))).toBe('var(--accent)')
  })
})

describe('what sets your leeway', () => {
  it('draws both limits on one scale, the lesser named as setting it', () => {
    const { container } = renderSignedIn(
      <LeewaySources spendable={budgetWith(500_000).spendable} />,
    )
    const [budget, cash] = Array.from(container.querySelectorAll<HTMLElement>('.leeway-limit'))
    expect(budget).toHaveTextContent('Left in budgets sets your leeway$600')
    expect(budget).toHaveClass('sets')
    expect(cash).toHaveTextContent('Safe in checking$5,000')
    expect(cash).not.toHaveClass('sets')
    // $600 against the larger $5,000, neither bar read out on top of its words.
    expect(filled(bar(budget!))).toBe('12%')
    expect(filled(bar(cash!))).toBe('100%')
    expect(tone(bar(cash!))).toBe('var(--muted)')
  })

  it('names the cash when checking holds less than the budgets', () => {
    const { container } = renderSignedIn(<LeewaySources spendable={budgetWith(17_800).spendable} />)
    expect(container.querySelectorAll('.leeway-limit')[1]).toHaveClass('sets')
  })

  it('draws two full bars when the limits tie, and two empty ones at zero', () => {
    const spendable = budgetWith(500_000).spendable!
    const tied = { ...spendable, budgetLeftCents: 60000, safeCents: 60000 }
    const first = renderSignedIn(<LeewaySources spendable={tied} />)
    expect(bars(first.container).map(filled)).toEqual(['100%', '100%'])
    first.unmount()
    const zero = { ...spendable, budgetLeftCents: 0, safeCents: 0 }
    const { container } = renderSignedIn(<LeewaySources spendable={zero} />)
    expect(bars(container).map(filled)).toEqual(['0%', '0%'])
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
    expect(region).toHaveTextContent('Safe in checking')
    expect(region.querySelectorAll('.leeway-limit')).toHaveLength(2)
  })
})

describe('the tab cards’ pictures', () => {
  it('shows how much of the cash in checking the bills take, red when they run past it', async () => {
    fakeServer({ get_cash_flow: () => cashFlow({ cashCents: 400_000, billsDueCents: 100_000 }) })
    renderSignedIn(<CashToPaydayCard />)
    const region = await card('Bills before payday')
    expect(filled(bar(region))).toBe('25%')
    expect(tone(bar(region))).toBe('var(--accent)')
    expect(region).toHaveTextContent('of $4,000 in checking')
  })

  it('fills the bar in red when the bills run past the cash, even with none left', async () => {
    fakeServer({
      get_cash_flow: () =>
        cashFlow({ cashCents: 0, billsDueCents: 80_000, shortfallCents: 80_000 }),
    })
    renderSignedIn(<CashToPaydayCard />)
    const region = await card('Bills before payday')
    expect(filled(bar(region))).toBe('100%')
    expect(tone(bar(region))).toBe('var(--over-fill)')
  })

  it('draws a shortfall amber while payday is only an estimate', async () => {
    fakeServer({
      get_cash_flow: () =>
        cashFlow({
          cashCents: 50_000,
          billsDueCents: 80_000,
          shortfallCents: 30_000,
          paydayEstimate: true,
        }),
    })
    renderSignedIn(<CashToPaydayCard />)
    expect(tone(bar(await card('Bills before payday')))).toBe('var(--warn-fill)')
  })

  it('draws no cash bar while the balance is unknown', async () => {
    fakeServer({ get_cash_flow: () => cashFlow({ cashKnown: false }) })
    renderSignedIn(<CashToPaydayCard />)
    expect(bars(await card('Bills before payday'))).toHaveLength(0)
  })

  it('marks how far through the period today is against the budget used', async () => {
    fakeServer({ get_spending_pace: () => pace(15) })
    renderSignedIn(<SpendingPaceCard />)
    const region = await card('Spending pace')
    expect(filled(bar(region))).toBe('43%')
    expect((bar(region).querySelector('.tick') as HTMLElement).style.left).toBe('50%')
    expect(tone(bar(region))).toBe('var(--accent)')
    expect(region).toHaveTextContent('Day 15 of 30')
  })

  it('draws the pace bar amber when spending is heading over', async () => {
    fakeServer({ get_spending_pace: () => pace(15, 120000) })
    renderSignedIn(<SpendingPaceCard />)
    expect(tone(bar(await card('Spending pace')))).toBe('var(--warn-fill)')
  })

  it('shows the top goal’s progress in its own color', async () => {
    const trip = goal({ name: 'Trip', targetCents: 100000, savedCents: 40000, color: '#ff8800' })
    fakeServer({ list_goals: () => [trip] })
    renderSignedIn(<TopGoalCard />)
    const region = await card('Your top goal')
    expect(filled(bar(region))).toBe('40%')
    expect(tone(bar(region))).toBe('rgb(255, 136, 0)')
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
    const region = await card('Net worth')
    // Drawn for the shape only; the card's words carry the figure.
    expect(region.querySelector('.tab-visual svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
