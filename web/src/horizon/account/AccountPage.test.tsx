import { fireEvent, screen, waitFor } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AccountHistory } from '../../../../server/src/domain/accountHistory'
import type { Account } from '../../api/client'
import { addDays } from '../../lib/dates'
import { paths, SCREEN_ROUTES } from '../../routes'
import { card, checking, savings, server } from '../../test/accounts'
import { failing, renderSignedIn, type Handlers } from '../../test/fake'
import { totalsOf } from '../../test/transactionTotals'
import { AccountPage } from './AccountPage'

const TODAY = '2026-11-17'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T18:00:00Z`))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The balance so many days ago, as a history holds it. */
const ago = (days: number, balanceCents: number) => ({ date: addDays(TODAY, -days), balanceCents })

/** A year that climbs to $2,500, never under $900 in the last three months. */
const CLIMBING: Partial<AccountHistory> = {
  points: [ago(365, 40_000), ago(60, 90_000), ago(30, 200_000)],
}

const NO_MONTHS = () => totalsOf({ averageMonth: null })

async function openAccount(
  account: Account,
  history: Partial<AccountHistory> = CLIMBING,
  handlers: Handlers = {},
) {
  server([account], {
    list_bills: () => ({ bills: [] }),
    find_recurring: () => [],
    list_transactions: () => ({ transactions: [], total: 0 }),
    get_account_history: () => ({
      accountId: account.id,
      points: [],
      estimatedBefore: null,
      ...history,
    }),
    get_transaction_totals: NO_MONTHS,
    ...handlers,
  })
  renderSignedIn(
    <Routes>
      <Route path={SCREEN_ROUTES.account} element={<AccountPage />} />
    </Routes>,
    { route: paths.account(account.id) },
  )
  const heading = await screen.findByRole('heading', { level: 1 })
  if (history.points) await waitFor(() => expect(why()).toHaveTextContent(/than|same/))
  return heading
}

const why = () => document.querySelector('.hz-why')!
const readout = () => screen.getAllByRole('region', { name: 'Where things stand' })[0]!
const lookAt = (day: number) =>
  fireEvent.change(screen.getByRole('slider', { name: 'The balance, day by day' }), {
    target: { value: String(day) },
  })

describe('checking', () => {
  it('says what it holds, how a year changed it, and what sat untouched', async () => {
    const heading = await openAccount(checking)
    expect(heading).toHaveTextContent('Everyday holds $2,500')
    expect(why()).toHaveTextContent('That is $2,100 more than in Nov 2025.')
    // The balance held when the ninety days start is the least: $400.
    expect(why()).toHaveTextContent('Its lowest in 90 days was $400')
    expect(readout()).toHaveTextContent('Available$2,400')
  })

  it('points out money that was never needed', async () => {
    await openAccount(checking, { points: [ago(200, 100_000), ago(100, 90_000)] })
    expect(why()).toHaveTextContent(
      'It never went under $900 in 90 days, so that much has been sitting still.',
    )
    expect(screen.getByRole('group', { name: 'The balance, day by day' })).toHaveTextContent(
      'Least in 90 days $900',
    )
  })

  it('names a day when little is known, and nothing for three months it has not seen', async () => {
    await openAccount(checking, { points: [ago(10, 250_000)] })
    expect(why()).toHaveTextContent(/^The same as on Nov 7\.$/)
  })

  it('leads with being overdrawn, and draws below nothing', async () => {
    const heading = await openAccount(
      { ...checking, balanceCents: -4_500 },
      { points: [ago(100, 9_000), ago(95, -2_000)] },
    )
    expect(heading).toHaveTextContent('Everyday is overdrawn by $45')
    expect(screen.queryByText(/Least in 90 days/)).toBeNull()
  })
})

describe('moving along the line', () => {
  it('says how the account stood that day, and which days are worked out', async () => {
    await openAccount(checking, { ...CLIMBING, estimatedBefore: addDays(TODAY, -60) })
    expect(readout()).toHaveTextContent('Move along the line to see any day.')
    lookAt(310)
    expect(readout()).toHaveTextContent('Sep 23, 2026')
    expect(readout()).toHaveTextContent('Held$900')
    expect(readout()).toHaveTextContent('More now$1,600')
    expect(readout()).toHaveTextContent('55 days ago.')
    lookAt(10)
    expect(readout()).toHaveTextContent('Worked out from its transactions.')
    lookAt(365)
    expect(readout()).toHaveTextContent('Today')
  })
})

describe('a card', () => {
  const owing = { ...card, aprPercent: 24 }

  it('says what is owed, that more is worse, and what carrying it costs', async () => {
    const heading = await openAccount(owing, { points: [ago(300, 20_000)] })
    expect(heading).toHaveTextContent('You owe $300 on Travel card')
    expect(why()).toHaveTextContent('That is $100 more than in Jan 2026.')
    expect(why().querySelector('.hz-tone-owe')).toHaveTextContent('$100 more')
    expect(why()).toHaveTextContent('Carrying it costs about $6 a month in interest.')
    expect(readout()).toHaveTextContent('Credit left$700')
    expect(screen.getByText(/Under 30% of the limit/)).toBeInTheDocument()
  })

  it('reads less owed as good', async () => {
    await openAccount(owing, { points: [ago(300, 90_000)] })
    expect(why().querySelector('.hz-tone-save')).toHaveTextContent('$600 less')
    lookAt(0)
    expect(readout()).toHaveTextContent('Less now$600')
  })

  it.each([
    [{ balanceCents: 0 }, 'Nothing is owed on Travel card'],
    [{ balanceCents: -2_000 }, 'Travel card owes you $20'],
    [{ balanceCents: null }, 'Travel card has no balance yet'],
  ])('is plain when nothing is owed', async (fields, words) => {
    expect(await openAccount({ ...card, ...fields }, {})).toHaveTextContent(words)
  })

  it('says when it charges nothing', async () => {
    await openAccount({ ...card, aprPercent: 0, creditLimitCents: null }, { points: [ago(9, 1)] })
    expect(why()).toHaveTextContent('It charges no interest, at 0%.')
    expect(readout()).not.toHaveTextContent('Credit left')
  })
})

describe('month by month', () => {
  it('says what is spent from it, and opens any month', async () => {
    await openAccount(checking, CLIMBING, { get_transaction_totals: () => totalsOf() })
    expect(await screen.findByText('What is spent from here')).toBeInTheDocument()
    expect(screen.getByText(/moves between your own accounts left out/)).toHaveTextContent(
      'About $41 a month',
    )
    expect(screen.getByRole('link', { name: 'See all of Nov 2026' })).toHaveAttribute(
      'href',
      paths.activity({ account: checking.id, range: '2026-11' }),
    )
  })

  it('reads an account that is only paid into as money in', async () => {
    const averageMonth = { spentCents: 0, incomeCents: 40_000 }
    const months = totalsOf().months.map((month) => ({
      ...month,
      spentCents: 0,
      incomeCents: 40_000,
    }))
    await openAccount(savings, CLIMBING, {
      get_transaction_totals: () => totalsOf({ months, averageMonth }),
    })
    expect(await screen.findByText('What comes in here')).toBeInTheDocument()
  })
})

describe('when something is missing', () => {
  it('still says what it holds before any day is known', async () => {
    const heading = await openAccount(savings, {})
    expect(heading).toHaveTextContent('Rainy day holds $9,000')
    expect(readout()).toHaveTextContent('Its days show here as Leeway sees them.')
  })

  it('never shows the old balance of an account no longer shared', async () => {
    const gone = { ...checking, unsharedAt: '2026-10-01T00:00:00Z' }
    const heading = await openAccount(gone, {})
    expect(heading).toHaveTextContent('Everyday is no longer shared')
    expect(screen.getByRole('region', { name: 'No longer shared' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Where things stand' })).toBeNull()
  })

  it('says when it is gone, and when accounts cannot be read', async () => {
    server([])
    const { unmount } = renderSignedIn(<AccountPage />, { route: paths.account(checking.id) })
    expect(await screen.findByRole('heading', { name: 'Account not found' })).toBeInTheDocument()
    unmount()
    server([], { list_accounts: failing('Try again.') })
    renderSignedIn(<AccountPage />, { route: paths.account(checking.id) })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leeway couldn’t read your accounts just now. Try again.',
    )
  })
})
