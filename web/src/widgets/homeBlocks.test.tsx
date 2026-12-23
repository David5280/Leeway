// Home's blocks under the accounts: the latest activity and the row of tab
// cards (Paycheck by paycheck has its own file, paycheckCard.test.tsx). Each opens the page a tap deeper
// where its figures are explained and acted on, never acting on Home itself.

import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  budgetFor,
  category,
  failing,
  fakeServer,
  renderSignedIn,
  settingsHandlers,
  transaction,
} from '../test/fake'
import { cashFlow } from '../test/planning'
import { LatestActivityWidget } from './LatestActivity'
import { TabRowWidget } from './TabRow'

afterEach(() => vi.unstubAllGlobals())

/** The card by its name, once loaded: then its one link, to the page a tap deeper, is there. */
function loaded(name: string) {
  return waitFor(() => {
    const region = screen.getByRole('region', { name })
    within(region).getByRole('link')
    return region
  })
}

describe('Latest activity', () => {
  const NAME = 'Latest activity'
  const groceries = category('Groceries')
  const budget = budgetFor([groceries], [])

  it('lists the newest with merchant, category and amount, and opens Activity', async () => {
    const latest = [
      transaction({
        id: 't1',
        date: '2026-11-16',
        name: 'COSTCO #12',
        amountCents: 8450,
        categoryId: groceries.id,
      }),
      // Filed under a transfer category the budget leaves out: a move, never spending.
      transaction({ id: 't2', date: '2026-11-15', name: 'To savings', categoryId: 'cat-move' }),
      transaction({ id: 't3', date: '2026-11-15', name: 'Refund', amountCents: -2500 }),
    ]
    const fake = fakeServer({
      list_transactions: () => ({ transactions: latest, total: latest.length }),
    })
    renderSignedIn(<LatestActivityWidget budget={budget} />)
    const card = await loaded(NAME)
    // Enough to fill a card stretched beside a tall one; past the first four, only what fits shows.
    expect(fake.actions('list_transactions')).toEqual([{ limit: 12 }])
    const lines = card.querySelectorAll('.tx-line')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toHaveTextContent('Groceries')
    expect(lines[0]).toHaveTextContent('$84.50')
    expect(lines[1]).toHaveTextContent('Transfer')
    expect(lines[1]!.querySelector('.money')).toHaveClass('money-muted')
    // Money in reads green, with its plus.
    expect(lines[2]!.querySelector('.money')).toHaveClass('money-in')
    expect(lines[2]).toHaveTextContent('+$25.00')
    expect(within(card).getByRole('link')).toHaveAttribute('href', '/spending/activity')
  })

  it('always shows the first four, and holds the rest for the room the card has', async () => {
    const latest = ['A', 'B', 'C', 'D', 'E', 'F'].map((name, index) =>
      transaction({ id: `t${index}`, date: '2026-11-16', name, amountCents: 100 }),
    )
    fakeServer({ list_transactions: () => ({ transactions: latest, total: latest.length }) })
    renderSignedIn(<LatestActivityWidget budget={budget} />)
    const card = await loaded(NAME)
    const lines = [...card.querySelectorAll('.tx-line')]
    expect(lines).toHaveLength(6)
    // jsdom has no layout, so no extra row is known to fit (components/FitRows.tsx).
    expect(lines.map((line) => line.closest('.fit-row-out') !== null)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
    ])
  })

  it('marks a transaction the bank has not settled yet as pending, with its amount', async () => {
    const pending = transaction({
      id: 't1',
      date: '2026-11-17',
      name: 'Corner Cafe',
      amountCents: 640,
      categoryId: groceries.id,
      pending: true,
    })
    fakeServer({ list_transactions: () => ({ transactions: [pending], total: 1 }) })
    renderSignedIn(<LatestActivityWidget budget={budget} />)
    const line = (await loaded(NAME)).querySelector('.tx-line')!
    expect(line).toHaveTextContent('Groceries, pending')
    expect(line).toHaveTextContent('$6.40')
  })

  it('says so when there are no transactions yet', async () => {
    fakeServer({ list_transactions: () => ({ transactions: [], total: 0 }) })
    renderSignedIn(<LatestActivityWidget budget={budget} />)
    const card = await screen.findByRole('region', { name: NAME })
    expect(await within(card).findByText('No transactions yet.')).toBeInTheDocument()
  })

  it('says why the activity could not be read', async () => {
    fakeServer(
      { ...settingsHandlers() },
      { '/api/actions/list_transactions': failing('Database is down') },
    )
    renderSignedIn(<LatestActivityWidget budget={budget} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
  })
})

describe('the tab row', () => {
  it('shows the four tab cards in the map order, each in its own tab color, opening its tab', async () => {
    fakeServer({
      get_cash_flow: () => cashFlow(),
      list_goals: () => [],
      get_net_worth: () => ({ assetsCents: 0, liabilitiesCents: 0, netWorthCents: 0, history: [] }),
      get_spending_pace: () => ({
        start: '2026-11-01',
        end: '2026-11-30',
        days: 30,
        categoryIds: [],
        budgetCents: 0,
        cumulative: [],
        projectedCents: 0,
      }),
    })
    renderSignedIn(<TabRowWidget />)
    await waitFor(() => expect(screen.getAllByRole('link')).toHaveLength(4))
    const slots = [...document.querySelectorAll<HTMLElement>('.tab-row-grid > .tab-row-slot')]
    expect(slots.map((slot) => slot.dataset.place)).toEqual(['pay', 'spend', 'goal', 'wealth'])
    expect(
      slots.map((slot) => [
        slot.querySelector('section')!.getAttribute('aria-label'),
        within(slot).getByRole('link').getAttribute('href'),
      ]),
    ).toEqual([
      ['Bills before payday', '/plan'],
      ['Spending pace', '/spending'],
      ['Your top goal', '/plan'],
      ['Net worth', '/wealth'],
    ])
  })
})
