// An investment account's holdings and its last year, from its bank, or the
// one reconnect that brings them in.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Connection, Output } from '../../api/client'
import { account, fakeServer, renderSignedIn, withBank } from '../../test/fake'
import { HOLDINGS_SHOWN, HoldingsCards } from './HoldingsCard'

type Investments = Output<'get_investments'>['accounts'][number]
type Holding = Investments['holdings'][number]

const brokerage = account({
  id: 'acc-brokerage',
  name: 'Brokerage',
  type: 'investment',
  connectionId: 'conn-1',
})

function holding(id: string, fields: Partial<Holding> = {}): Holding {
  return {
    securityId: id,
    name: `Fund ${id}`,
    ticker: id.toUpperCase(),
    securityType: 'etf',
    quantity: 1,
    valueCents: 10_000,
    costBasisCents: 8_000,
    gainCents: 2_000,
    ...fields,
  }
}

function investments(fields: Partial<Investments> = {}): Investments {
  return {
    accountId: brokerage.id,
    holdings: [
      holding('vti', { name: 'Total Market Index', valueCents: 300_000, gainCents: 50_000 }),
      holding('bnd', { name: 'Bond Fund', valueCents: 100_000, gainCents: -5_000 }),
    ],
    valueCents: 400_000,
    balanceCents: 400_000,
    gain: { gainCents: 45_000, costBasisCents: 355_000, percent: 12.7, unknownCost: 0 },
    year: { incomeCents: 4_500, addedCents: 40_000, feesCents: 400 },
    recent: [
      {
        date: '2026-11-01',
        kind: 'dividend',
        name: 'Dividend',
        securityName: 'Total Market Index',
        ticker: 'VTI',
        quantity: null,
        amountCents: -1_250,
        feesCents: null,
      },
    ],
    ...fields,
  }
}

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

function serve(accounts: Investments[], status: Connection['investments'] = 'shared') {
  return fakeServer({
    get_investments: () => ({ accounts, totals: null }),
    list_connections: () => [connection(status)],
  })
}

describe('HoldingsCards', () => {
  it('leads with the gain on what was paid, then each holding with its share and gain', async () => {
    const server = serve([investments()])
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
    serve([investments()])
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
      serve([investments({ balanceCents })])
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
    serve([investments({ holdings: many })])
    renderSignedIn(<HoldingsCards account={brokerage} />, { status: withBank })
    const card = within(await screen.findByRole('region', { name: 'Holdings' }))
    expect(card.getAllByText(/^Fund f/)).toHaveLength(HOLDINGS_SHOWN)
    await userEvent.setup().click(card.getByRole('button', { name: 'Show 2 more' }))
    expect(card.getAllByText(/^Fund f/)).toHaveLength(HOLDINGS_SHOWN + 2)
  })

  it('says so when the bank gives no cost, rather than a gain of nothing', async () => {
    serve([investments({ gain: null })])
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
