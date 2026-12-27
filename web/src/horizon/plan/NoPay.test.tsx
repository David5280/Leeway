import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { essentials, fundChoice, offerView } from '../../test/emergency'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { NoPay } from './NoPay'

/** $6,000 in checking, on $2,000 a month of essentials. */
const FUND = offerView({
  essentials: essentials({ cents: 200_000 }),
  accounts: [fundChoice({ id: 'check', name: 'Everyday', balanceCents: 600_000 })],
})

function show(fund: typeof FUND | null) {
  const { today, ahead } = exampleHorizon()
  const server = fakeServer({
    get_emergency_fund: () => fund,
    list_bills: () => ({ bills: [], ended: [], monthlyCents: 0, subscriptionsMonthlyCents: 0 }),
  })
  renderSignedIn(<NoPay today={today} ahead={{ ...ahead!, usual: usualLeaving(80_000) }} />)
  return server
}

describe('NoPay', () => {
  it('says how long the cash lasts both ways, and draws each standing against the longest', async () => {
    show(FUND)
    const region = await screen.findByRole('region', { name: 'If your pay stopped' })
    expect(region).toHaveTextContent(
      'Your cash would last 5 weeks living as usual, or 2 months paying only what you have to.',
    )
    const rows = within(region).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Your cash today, $6,0005 weeks to 2 months')
    expect(rows[1]).toHaveTextContent('After paying the cards today, $4,0003 to 7 weeks')
    expect(rows.at(-1)).toHaveTextContent(
      'Emergency fund full, around Aug 2027, $9,5008 weeks to 4 months',
    )
    const reach = rows.map((row) =>
      [...row.querySelectorAll<HTMLElement>('.hz-bar')].reduce(
        (all, bar) => all + parseFloat(bar.style.width),
        0,
      ),
    )
    expect(Math.max(...reach)).toBeCloseTo(100, 5)
  })

  it('is not there while essentials are not known', async () => {
    const server = show(null)
    await waitFor(() => expect(server.actions('list_bills')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
