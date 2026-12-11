// Subscriptions: what they cost a month and a year (summary.ts), a typical
// month to measure them against, the drill-down behind the year, and the
// Spending section that shows them with charges found but not tracked.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bill, RecurringSeries } from '../../api/client'
import { subscriptionsDrill } from '../../lib/drills/subscriptions'
import type { MonthlyTotals } from '../../lib/flows'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { NO_BILLS } from '../../test/spending'
import { SubscriptionsPage } from '../Subscriptions'
import { namesOf } from '../plan/FoundCharges'
import { shareOfSpending, summarize, typicalMonthCents } from './summary'

/** A subscription tracked at `dollars`, monthly unless told otherwise. */
function sub(name: string, dollars: number, fields: Partial<Bill> = {}): Bill {
  const amountCents = dollars * 100
  return {
    id: `bill-${name.toLowerCase()}`,
    name,
    kind: 'subscription',
    amountCents,
    cadence: 'month',
    anchorDate: '2026-11-12',
    matchPattern: null,
    categoryId: null,
    autopay: true,
    reads: 'bank_text',
    accountId: null,
    lastPaidDate: '2026-11-12',
    lastPaidCents: amountCents,
    nextDueDate: '2026-12-12',
    daysUntilDue: 25,
    status: 'upcoming',
    monthlyCents: amountCents,
    ...fields,
  } as Bill
}

/** A month of spending, `current` for the one still running. */
const month = (start: string, dollars: number, current = false) => ({
  start,
  end: start,
  current,
  spentCents: dollars * 100,
  incomeCents: 0,
  unfiledInCents: 0,
  categories: [],
})

/** A repeating charge found in history and not tracked. */
function found(name: string, dollars: number, fields: Partial<RecurringSeries> = {}) {
  return {
    key: name.toLowerCase(),
    name,
    direction: 'out',
    cadence: 'month',
    typicalAmountCents: dollars * 100,
    amountVaries: false,
    count: 4,
    lastDate: '2026-11-03',
    nextDate: '2026-12-03',
    categoryId: null,
    accountId: null,
    suggestedKind: 'subscription',
    ...fields,
  } as RecurringSeries
}

describe('summarize', () => {
  it('keeps subscriptions alone, biggest first, a month and a year each', () => {
    const subs = summarize([
      sub('Netflix', 15),
      sub('Rent', 1500, { kind: 'bill' }),
      sub('Spotify', 12),
      sub('Domain', 2, { cadence: 'year', amountCents: 2400, monthlyCents: 200 }),
    ])
    expect(subs.list.map((one) => one.bill.name)).toEqual(['Netflix', 'Spotify', 'Domain'])
    expect(subs.monthlyCents).toBe(2900)
    expect(subs.yearlyCents).toBe(34800)
    expect(subs.list[2]).toMatchObject({ monthlyCents: 200, yearlyCents: 2400 })
    // Each in its own color, in turn.
    expect(new Set(subs.list.map((one) => one.color)).size).toBe(3)
  })

  it('says by how much a last charge went over the tracked amount, never under', () => {
    const subs = summarize([
      sub('Netflix', 15, { lastPaidCents: 1799 }),
      sub('Spotify', 12, { lastPaidCents: 1000 }),
      sub('Max', 10, { lastPaidCents: null }),
    ])
    expect(subs.list.map((one) => one.raisedCents)).toEqual([299, null, null])
  })

  it('puts subscriptions of the same cost in name order, and is empty with none', () => {
    const subs = summarize([sub('Max', 10), sub('Hulu', 10)])
    expect(subs.list.map((one) => one.bill.name)).toEqual(['Hulu', 'Max'])
    expect(summarize([])).toEqual({ list: [], monthlyCents: 0, yearlyCents: 0 })
  })
})

describe('a typical month', () => {
  const totals = (months: ReturnType<typeof month>[], first: string | null = null) =>
    ({ firstTransactionDate: first, months }) as MonthlyTotals

  it('is the middle of the last three whole months, not the one running', () => {
    const months = [
      month('2026-07-01', 9000),
      month('2026-08-01', 3000),
      month('2026-09-01', 2000),
      month('2026-10-01', 2500),
      month('2026-11-01', 100, true),
    ]
    expect(typicalMonthCents(totals(months))).toBe(250000)
  })

  it('averages the middle two of an even count, and skips a month the history only half covers', () => {
    const months = [month('2026-09-01', 500), month('2026-10-01', 2000), month('2026-11-01', 3000)]
    expect(typicalMonthCents(totals(months, '2026-09-15'))).toBe(250000)
    expect(typicalMonthCents(totals([month('2026-11-01', 100, true)]))).toBeNull()
  })

  it('measures subscriptions against it, at least 1%', () => {
    expect(shareOfSpending(30000, 250000)).toBe("That's 12% of what you spend in a typical month.")
    expect(shareOfSpending(100, 1000000)).toBe("That's 1% of what you spend in a typical month.")
    expect(shareOfSpending(0, 250000)).toBeNull()
    expect(shareOfSpending(30000, 0)).toBeNull()
  })
})

describe('subscriptionsDrill', () => {
  it('takes a month of them times twelve, each listed and opening on Subscriptions', () => {
    const drill = subscriptionsDrill(summarize([sub('Netflix', 15), sub('Spotify', 12)]))
    expect(drill.figure).toEqual({ cents: 32400 })
    expect(drill.math.terms.map((term) => term.value)).toEqual([{ cents: 2700 }, { text: '12' }])
    expect(drill.items!.rows[0]).toMatchObject({
      label: 'Netflix',
      detail: 'Monthly',
      to: '/spending/subscriptions?bill=bill-netflix',
    })
    expect(drill.more).toBeUndefined()
  })
})

describe('namesOf', () => {
  it('names one, two, three, then counts the rest', () => {
    const names = (...list: string[]) => namesOf(list.map((name) => found(name, 5)))
    expect(names('Hulu')).toBe('Hulu')
    expect(names('Hulu', 'Max')).toBe('Hulu and Max')
    expect(names('Hulu', 'Max', 'iCloud')).toBe('Hulu, Max and iCloud')
    expect(names('Hulu', 'Max', 'iCloud', 'Peacock', 'Disney')).toBe('Hulu, Max, iCloud and 2 more')
  })
})

/** The Subscriptions section with these bills and found charges, at this address. */
function renderPage(
  bills: Bill[],
  series: RecurringSeries[] = [],
  route = '/spending/subscriptions',
) {
  const server = fakeServer({
    list_bills: () => ({ ...NO_BILLS, bills }),
    get_monthly_totals: () => ({
      firstTransactionDate: '2026-01-02',
      months: [month('2026-09-01', 2000), month('2026-10-01', 2500), month('2026-11-01', 3000)],
    }),
    find_recurring: () => series,
    list_categories: () => [],
    track_recurring: (input) => sub('Hulu', 8, { kind: input.kind as Bill['kind'] }),
  })
  renderSignedIn(
    <Routes>
      <Route path="*" element={<SubscriptionsPage />} />
    </Routes>,
    { route },
  )
  return server
}

beforeEach(() => {
  // Pinned, so a renewal day reads as a date, never as Tomorrow, whenever this runs.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the Subscriptions section', () => {
  it('leads with the year, against a typical month, then each one biggest first', async () => {
    renderPage([sub('Spotify', 12), sub('Netflix', 18, { lastPaidCents: 2000 })])
    const lead = await screen.findByRole('button', { name: /Subscriptions/ })
    expect(within(lead).getByText('$360')).toBeInTheDocument()
    expect(lead).toHaveTextContent('$30 a month across 2 subscriptions.')
    expect(lead).toHaveTextContent("That's 1% of what you spend in a typical month.")
    const rows = within(screen.getByRole('region', { name: 'Each subscription' }))
    const links = rows.getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/spending/subscriptions?bill=bill-netflix',
      '/spending/subscriptions?bill=bill-spotify',
    ])
    expect(links[0]).toHaveTextContent('Monthly, renews Sat, Dec 12')
    expect(links[0]).toHaveTextContent('Last charge was $2.00 more')
    expect(links[0]).toHaveTextContent('$216 a year')
  })

  it('says when a renewal has gone by unpaid', async () => {
    renderPage([sub('Spotify', 12, { status: 'overdue' })])
    const row = await screen.findByRole('link', { name: /Spotify/ })
    expect(within(row).getByText(/Monthly, overdue since/)).toHaveClass('over')
  })

  it('opens a subscription right here, from its row or its address', async () => {
    renderPage([sub('Spotify', 12)], [], '/spending/subscriptions?bill=bill-spotify')
    expect(await screen.findByRole('form', { name: 'Edit Spotify' })).toBeVisible()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('form', { name: 'Edit Spotify' })).toBeNull()
    await user.click(screen.getByRole('link', { name: /Spotify/ }))
    expect(await screen.findByRole('form', { name: 'Edit Spotify' })).toBeVisible()
  })

  it('adds one here, starting as a subscription, with none tracked or some', async () => {
    renderPage([sub('Rent', 1500, { kind: 'bill' })])
    expect(await screen.findByText('No subscriptions tracked')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Add a subscription' }))
    const form = within(await screen.findByRole('form', { name: 'New subscription' }))
    expect(
      within(form.getByRole('group', { name: 'Kind' })).getByRole('button', {
        name: 'Subscription',
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('offers Add a subscription beside the list too', async () => {
    renderPage([sub('Spotify', 12)])
    const rows = within(await screen.findByRole('region', { name: 'Each subscription' }))
    await userEvent.setup().click(rows.getByRole('button', { name: 'Add a subscription' }))
    expect(await screen.findByRole('form', { name: 'New subscription' })).toBeVisible()
  })

  it('names charges that repeat like subscriptions and are not tracked', async () => {
    renderPage(
      [sub('Netflix', 15)],
      [
        found('Hulu', 8),
        found('iCloud', 3),
        found('Gym', 40, { suggestedKind: 'bill' }),
        found('Payroll', 2000, { direction: 'in' }),
        found('Domain', 24, { cadence: 'year' }),
      ],
    )
    const card = within(await screen.findByRole('region', { name: 'Found in your history' }))
    expect(card.getByText(/Hulu, iCloud and Domain repeat like subscriptions/)).toHaveTextContent(
      'about $156 a year',
    )
    // Only the ones that read like subscriptions, each tracked right here.
    expect(card.queryByText('Gym')).toBeNull()
    const hulu = within(card.getByRole('group', { name: 'Track Hulu as' }))
    expect(hulu.getByRole('button', { name: 'Subscription' })).toHaveClass('primary')
    expect(card.queryByRole('link')).toBeNull()
  })

  it('tracks a found charge here, as the kind picked', async () => {
    const server = renderPage([sub('Netflix', 15)], [found('Hulu', 8)])
    const card = within(await screen.findByRole('region', { name: 'Found in your history' }))
    await userEvent.setup().click(card.getByRole('button', { name: 'Subscription' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Hulu tracked as a subscription')
    await waitFor(() =>
      expect(server.actions('track_recurring')).toEqual([{ key: 'hulu', kind: 'subscription' }]),
    )
  })

  it('reads one found charge as one', async () => {
    renderPage([], [found('Hulu', 8)])
    expect(await screen.findByRole('region', { name: 'Found in your history' })).toHaveTextContent(
      "Hulu repeats like a subscription, about $96 a year, and isn't tracked yet.",
    )
  })

  it('shows why bills could not load', async () => {
    fakeServer({}, { '/api/actions/list_bills': () => new Response('{}', { status: 500 }) })
    renderSignedIn(<SubscriptionsPage />, { route: '/spending/subscriptions' })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
