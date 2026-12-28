// An investment account's holdings and its last year, from its bank, or the
// one reconnect that brings them in.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Connection } from '../../api/client'
import type { Held } from '../../lib/investmentGrowth'
import { account, fakeServer, renderSignedIn, withBank } from '../../test/fake'
import { holding, investmentsOf } from '../../test/investments'
import { HOLDINGS_SHOWN, HoldingsCards } from './HoldingsCard'

const brokerage = account({
  id: 'acc-brokerage',
  name: 'Brokerage',
  type: 'investment',
  connectionId: 'conn-1',
})

function connection(investmentsStatus: Connection['investments']): Connection {
  return {
    id: 'conn-1',
    provider: 'plaid',
    institutionName: 'Fidelity',
    status: 'active',
    lastSyncedAt: null,
    lastError: null,
    accountCount: 1,
    unsharedCount: 0,
    liabilities: null,
    investments: investmentsStatus,
  }
}

function serve(accounts: Held[], status: Connection['investments'] = 'shared') {
  return fakeServer({
    get_investments: () => ({ accounts, totals: null }),
    list_connections: () => [connection(status)],
  })
}

describe('HoldingsCards', () => {
  it('leads with the gain on what was paid, then each holding with its share and gain', async () => {
    const server = serve([investmentsOf(brokerage.id)])
    renderSignedIn(<HoldingsCards account={brokerage} />, { status: withBank })
    const card = within(await screen.findByRole('region', { name: 'Holdings' }))
    expect(card.getByText(/on what you paid/).textContent).toBe('Up $450 (12.7%) on what you paid')
    expect(card.getByText('VTI · 75% of this account')).toBeVisible()
    expect(card.getByText('+$500')).toBeVisible()
    // The holdings and the balance agree, so there is nothing to explain.
    expect(card.queryByText(/than the balance/)).toBeNull()
    expect(card.getByText('−$50')).toBeVisible()
    expect(server.actions('get_investments')).toEqual([{ accountId: 'acc-brokerage' }])
  })

  it('adds up the last year and lists the latest activity, money in marked "+"', async () => {
    serve([investmentsOf(brokerage.id)])
    renderSignedIn(<HoldingsCards account={brokerage} />, { status: withBank })
    const year = within(await screen.findByRole('region', { name: 'Last 12 months' }))
    expect(year.getByText('Dividends and interest').nextSibling?.textContent).toBe('+$45')
    expect(year.getByText('Put in').nextSibling?.textContent).toBe('$400')
    expect(year.getByText('Fees').nextSibling?.textContent).toBe('$4.00')
    expect(year.getByText('Dividend VTI')).toBeVisible()
    expect(year.getByText('+$12.50')).toBeVisible()
  })

  it('says which to go by when the holdings and the balance are apart', async () => {
    const saysAt = async (balanceCents: number, words: string) => {
      serve([investmentsOf(brokerage.id, { balanceCents })])
      const { unmount } = renderSignedIn(<HoldingsCards account={brokerage} />, {
        status: withBank,
      })
      expect(await screen.findByRole('region', { name: 'Holdings' })).toHaveTextContent(words)
      unmount()
    }
    await saysAt(413_500, 'These add up to $135 less than the balance.')
    await saysAt(390_000, 'These add up to $100 more than the balance.')
  })

  it('shows the largest few, the rest behind Show more', async () => {
    const many = Array.from({ length: HOLDINGS_SHOWN + 2 }, (_, i) => holding(`f${i}`))
    serve([investmentsOf(brokerage.id, { holdings: many })])
    renderSignedIn(<HoldingsCards account={brokerage} />, { status: withBank })
    const card = within(await screen.findByRole('region', { name: 'Holdings' }))
    expect(card.getAllByText(/^Fund f/)).toHaveLength(HOLDINGS_SHOWN)
    await userEvent.setup().click(card.getByRole('button', { name: 'Show 2 more' }))
    expect(card.getAllByText(/^Fund f/)).toHaveLength(HOLDINGS_SHOWN + 2)
  })

  it('says so when the bank gives no cost, rather than a gain of nothing', async () => {
    serve([investmentsOf(brokerage.id, { gain: null })])
    renderSignedIn(<HoldingsCards account={brokerage} />, { status: withBank })
    expect(await screen.findByText("Your bank doesn't say what was paid for these.")).toBeVisible()
  })

  it('asks for the one reconnect while the bank waits on the OK', async () => {
    serve([], 'needs_consent')
    renderSignedIn(<HoldingsCards account={brokerage} />, { status: withBank })
    const prompt = within(await screen.findByRole('region', { name: 'Holdings' }))
    expect(
      prompt.getByText('Reconnect Fidelity once to bring in investment holdings and gains.'),
    ).toBeVisible()
    expect(prompt.getByRole('button', { name: 'Reconnect Fidelity' })).toBeVisible()
  })

  it('shows nothing when the bank shares no holdings and needs nothing', async () => {
    const server = serve([], 'none')
    renderSignedIn(<HoldingsCards account={brokerage} />, { status: withBank })
    await waitFor(() => expect(server.actions('list_connections')).toHaveLength(1))
    expect(screen.queryByRole('region', { name: 'Holdings' })).toBeNull()
  })
})
