// Spending's trend cards: the last few periods drawn in place with how the
// period on screen compares to the ones before it, and the top merchants with
// the biggest one's share of all spending (TrendCards.tsx).

import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { budgetFor, failing, fakeServer, renderSignedIn } from '../../test/fake'
import { groceries } from '../../test/spending'
import { againstUsual, MERCHANTS_SHOWN, MerchantsCard, SpendingTrendCard } from './TrendCards'

afterEach(() => vi.unstubAllGlobals())

/** Periods as get_trends returns them, oldest first, this one last, with what each spent. */
const trends = (...spent: number[]) =>
  spent.map((spentCents, index) => ({
    offset: index - spent.length + 1,
    start: `2026-${String(index + 6).padStart(2, '0')}-01`,
    end: `2026-${String(index + 6).padStart(2, '0')}-28`,
    spentCents,
    incomeCents: 0,
    categories: [],
  }))

/** $240 of groceries spent this month, $600 budgeted. */
const budget = budgetFor([groceries], [{ categoryId: groceries.id, amountCents: 24000 }])

const card = (name: string) => screen.findByRole('region', { name })

describe('againstUsual', () => {
  it('sets the period beside the average of the periods before it', () => {
    expect(againstUsual(trends(40000, 60000, 30000), 0)).toEqual({
      spentCents: 30000,
      usualCents: 50000,
    })
    expect(againstUsual(trends(40000, 60000, 30000), -1)).toEqual({
      spentCents: 60000,
      usualCents: 40000,
    })
  })

  it('has nothing to say of the oldest period drawn, or one not drawn', () => {
    expect(againstUsual(trends(40000, 60000), -1)).toBeNull()
    expect(againstUsual(trends(40000, 60000), -7)).toBeNull()
  })

  it('leaves out periods with nothing spent, from before the bank history', () => {
    expect(againstUsual(trends(0, 0, 60000, 30000), 0)).toEqual({
      spentCents: 30000,
      usualCents: 60000,
    })
    expect(againstUsual(trends(0, 30000), 0)).toBeNull()
  })
})

describe('spending over time', () => {
  it('draws the periods and says this one so far against the usual', async () => {
    const server = fakeServer({ get_trends: () => trends(40000, 60000, 24000) })
    renderSignedIn(<SpendingTrendCard period={0} budget={budget} />)
    const region = await card('Spending over time')
    expect(await within(region).findByText(/so far, of a usual/)).toHaveTextContent(
      '$240 so far, of a usual $500.',
    )
    within(region).getByRole('img', { name: 'Spending by period' })
    expect(within(region).getByRole('link', { name: /^Each month/ })).toHaveAttribute(
      'href',
      '/spending/over-time',
    )
    expect(server.actions('get_trends')).toEqual([{ periods: 6 }])
  })

  it('says how far past the usual this period has already gone', async () => {
    fakeServer({ get_trends: () => trends(40000, 60000, 70000) })
    renderSignedIn(<SpendingTrendCard period={0} budget={budget} />)
    const region = await card('Spending over time')
    expect(await within(region).findByText(/than the usual/)).toHaveTextContent(
      '$200 more than the usual $500.',
    )
  })

  it('says how a finished period came out against the ones before it', async () => {
    fakeServer({ get_trends: () => trends(40000, 30000, 24000) })
    renderSignedIn(<SpendingTrendCard period={-1} budget={budget} />)
    const region = await card('Spending over time')
    expect(await within(region).findByText(/than the usual/)).toHaveTextContent(
      '$100 less than the usual $400.',
    )
    expect(within(region).getByRole('link', { name: /^Each month/ })).toHaveAttribute(
      'href',
      '/spending/over-time?period=-1',
    )
  })

  it('says when a finished period came out right at the usual', async () => {
    fakeServer({ get_trends: () => trends(40000, 40000, 24000) })
    renderSignedIn(<SpendingTrendCard period={-1} budget={budget} />)
    const region = await card('Spending over time')
    expect(await within(region).findByText(/Right at/)).toHaveTextContent(
      'Right at the usual $400.',
    )
  })

  it('draws the bars with no sentence when there is nothing before to compare', async () => {
    fakeServer({ get_trends: () => trends(24000) })
    renderSignedIn(<SpendingTrendCard period={0} budget={budget} />)
    const region = await card('Spending over time')
    await within(region).findByRole('img', { name: 'Spending by period' })
    expect(within(region).queryByText(/usual/)).toBeNull()
  })

  it('says why the periods could not load', async () => {
    fakeServer({}, { '/api/actions/get_trends': failing('Trends are down', 500) })
    renderSignedIn(<SpendingTrendCard period={0} budget={budget} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Trends are down')
  })
})

describe('where the most went', () => {
  const merchants = [
    { merchant: 'Corner market', spentCents: 12000, count: 3 },
    { merchant: 'Hardware shop', spentCents: 3000, count: 1 },
  ]

  it('names the biggest merchant’s share of all spending, then the top few as bars', async () => {
    const server = fakeServer({ top_merchants: () => merchants })
    renderSignedIn(<MerchantsCard period={-1} budget={budget} />)
    const region = await card('Top merchants')
    // $120 of the $240 spent in all.
    expect(await within(region).findByText(/of all spending/)).toHaveTextContent(
      'Corner market took 50% of all spending, over 3 visits.',
    )
    expect(region.querySelectorAll('.merchant-row')).toHaveLength(2)
    expect(within(region).getByRole('link', { name: 'Top merchants, last month' })).toHaveAttribute(
      'href',
      '/spending/merchants?period=-1',
    )
    expect(server.actions('top_merchants')).toEqual([{ offset: -1, limit: MERCHANTS_SHOWN }])
  })

  it('counts one visit as one, and never more than all of the spending', async () => {
    fakeServer({
      top_merchants: () => [{ merchant: 'Hardware shop', spentCents: 30000, count: 1 }],
    })
    renderSignedIn(<MerchantsCard period={0} budget={budget} />)
    expect(await within(await card('Top merchants')).findByText(/of all/)).toHaveTextContent(
      'Hardware shop took 100% of all spending, over 1 visit.',
    )
  })

  it('says when nothing has gone to a merchant yet', async () => {
    fakeServer({ top_merchants: () => [] })
    renderSignedIn(<MerchantsCard period={0} budget={budget} />)
    const region = await card('Top merchants')
    expect(
      await within(region).findByText('No spending at a merchant in this period yet.'),
    ).toBeInTheDocument()
  })

  it('says why the merchants could not load', async () => {
    fakeServer({}, { '/api/actions/top_merchants': failing('Merchants are down', 500) })
    renderSignedIn(<MerchantsCard period={0} budget={budget} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Merchants are down')
  })
})
