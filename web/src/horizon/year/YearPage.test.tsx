import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OutsideMoney } from '../../../../server/src/domain/outsideMoney'
import type { MonthlyTotals } from '../../lib/flows'
import { paths } from '../../routes'
import { category, failing, fakeServer, renderSignedIn, transaction } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { YearPage } from './YearPage'
import { YearTurn } from './YearTurn'

type Month = MonthlyTotals['months'][number]

const RENT = category('Rent', { id: 'rent' })

/** A month with $1,000 in and what is given out, the same amount of it rent. */
const month = (start: string, spentCents: number, fields: Partial<Month> = {}): Month => ({
  start,
  end: start,
  current: false,
  incomeCents: 100_000,
  unfiledInCents: 0,
  spentCents,
  categories: [{ categoryId: 'rent', amountCents: 50_000 }],
  ...fields,
})

const KEPT = [
  month('2025-12-01', 90_000),
  month('2026-01-01', 60_000),
  month('2026-02-01', 80_000),
  month('2026-03-01', 70_000, { current: true }),
]

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-03-10T18:00:00Z'), toFake: ['Date'] }))
afterEach(() => vi.useRealTimers())

/** Two big things, the dearer one in March. */
const BIG = {
  leastCents: 20_000,
  totalCents: 100_000,
  aMonthCents: 45_000,
  things: [
    { id: 'tv', accountId: 'card', name: 'Big TV Store', date: '2026-01-20', amountCents: 25_000 },
    { id: 'trip', accountId: 'card', name: 'Acme Air', date: '2026-03-02', amountCents: 75_000 },
  ],
}

const NOTHING: OutsideMoney = { totalCents: 0, count: 0, biggest: [] }

async function openYear(
  months: Month[],
  { horizon = exampleHorizon(), outside = NOTHING, big = BIG } = {},
) {
  fakeServer({
    get_monthly_totals: () => ({
      firstTransactionDate: months[0]?.start ?? null,
      months,
      usual: null,
    }),
    list_categories: () => [RENT],
    get_horizon: () => horizon,
    get_outside_money: () => outside,
    get_big_things: () => big,
  })
  renderSignedIn(<YearPage />, { route: paths.year() })
  return screen.findByRole('heading', { level: 1 })
}

const river = () => screen.getByRole('region', { name: 'Where every dollar went' })
const rows = () =>
  within(river())
    .getAllByRole('listitem')
    .map((row) => row.textContent)

describe('a year of money', () => {
  it('says what was kept, where the rest went, and the best and hardest months', async () => {
    expect(await openYear(KEPT)).toHaveTextContent('You kept $900 of what 2026 brought in')
    expect(screen.getByText(/of every \$100/)).toHaveTextContent(
      'That is $30 of every $100. This month is still running.',
    )
    expect(rows()).toEqual(['You kept$900', 'Rent$1,500', 'Not sorted yet$600'])
    const links = within(river()).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      paths.category('rent'),
      paths.activity({ category: 'uncategorized' }),
    ])
    expect(screen.getByText(/was the best month/)).toHaveTextContent(
      'Jan was the best month, with $400 left. Feb was the hardest, with $200 left.',
    )
    expect(await screen.findByText(/Keep as much every month until/)).toHaveTextContent(/65/)
  })

  it('shows another year when it is picked', async () => {
    await openYear(KEPT)
    await userEvent.click(screen.getByRole('button', { name: '2025' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'You kept $100 of what 2025 brought in',
    )
    expect(screen.getByRole('button', { name: '2025' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/It counts from/)).toHaveTextContent('Dec 2025, your first whole month')
    // One month has none to compare with.
    expect(screen.queryByText(/was the best month/)).toBeNull()
  })

  it('says what a year cost when more went out than came in, and what covered it', async () => {
    const title = await openYear([month('2026-01-01', 110_000), month('2026-02-01', 140_000)])
    expect(title).toHaveTextContent('2026 cost $500 more than it brought in')
    expect(screen.getByText(/For every \$100/)).toHaveTextContent('$125 went out')
    expect(screen.getByText(/what 2026 did not bring in/)).toBeInTheDocument()
    expect(rows()).toEqual(['Rent$1,000', 'Not sorted yet$1,500'])
    expect(river().querySelector('rect.hz-owe')).not.toBeNull()
    expect(screen.getByText(/was the best month/)).toHaveTextContent(
      'Jan was the best month, only $100 short. Feb was the hardest, with $400 more out than in.',
    )
    expect(screen.queryByText(/Keep as much/)).toBeNull()
    expect(screen.queryByRole('group', { name: 'Year to show' })).toBeNull()
  })

  const SHORT = [month('2026-01-01', 110_000), month('2026-02-01', 140_000)]
  const moneyIn = (id: string, name: string, amountCents: number) =>
    transaction({ id, name, amountCents, date: '2026-01-15' })
  const covered = () => screen.findByRole('region', { name: 'What covered the difference' })

  it('says cards or balances covered it when nothing came from outside', async () => {
    await openYear(SHORT)
    expect(await covered()).toHaveTextContent('All $500 went on cards or came out of what you had.')
  })

  it('lists what came in from outside, each opening to be filed', async () => {
    const loan = moneyIn('loan', 'Deposit', -30_000)
    const small = moneyIn('small', 'Online deposit', -6_000)
    const outside = { totalCents: 40_000, count: 4, biggest: [loan, small] }
    await openYear(SHORT, { outside })
    const section = await covered()
    expect(section).toHaveTextContent('$400 came in from outside the accounts Leeway knows')
    expect(section).toHaveTextContent('And 2 smaller.')
    expect(section).toHaveTextContent('The other $100 went on cards or came out of what you had.')
    const bars = [...section.querySelectorAll<HTMLElement>('.hz-bar')]
    expect(bars.map((bar) => bar.style.width)).toEqual(['100%', '20%'])
    await userEvent.click(within(section).getByRole('button', { name: /^Deposit/ }))
    const sheet = await screen.findByRole('dialog', { name: /Deposit/ })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(sheet).not.toBeInTheDocument())
  })

  it('stops at what came in when that covers all of it', async () => {
    const loan = moneyIn('loan', 'Deposit', -90_000)
    await openYear(SHORT, { outside: { totalCents: 90_000, count: 1, biggest: [loan] } })
    const section = await covered()
    expect(section).not.toHaveTextContent(/smaller|went on cards/)
  })

  it('leaves out a share of nothing', async () => {
    await openYear([month('2026-01-01', 50_000, { incomeCents: 0 })])
    expect(screen.queryByText(/every \$100/)).toBeNull()
    expect(rows()).toEqual(['Rent$500'])
  })

  it('promises nothing more to someone already retired', async () => {
    const horizon = exampleHorizon()
    const later = horizon.later && { ...horizon.later, monthsToGo: 0 }
    await openYear(KEPT, { horizon: { ...horizon, later } })
    expect(screen.queryByText(/Keep as much/)).toBeNull()
  })

  it('waits for a first whole month', async () => {
    expect(await openYear([])).toHaveTextContent('No year to show yet')
  })

  it('says when it could not be read', async () => {
    fakeServer({
      get_monthly_totals: failing('No connection'),
      list_categories: () => [RENT],
      get_horizon: () => exampleHorizon(),
    })
    renderSignedIn(<YearPage />, { route: paths.year() })
    await waitFor(() =>
      expect(screen.getByText(/couldn’t read your year/)).toHaveTextContent('No connection'),
    )
  })
})

describe('the line at the turn of the year', () => {
  const show = (today: string) =>
    render(
      <MemoryRouter>
        <YearTurn today={today} />
      </MemoryRouter>,
    ).container.textContent

  it('leads to the year nearly over, then to the one just done, and is gone after January', () => {
    expect(show('2026-12-20')).toBe('2026 is nearly over. See where every dollar went')
    expect(show('2027-01-05')).toBe('2026 is done. See where every dollar went')
    expect(show('2027-02-01')).toBe('')
  })
})
