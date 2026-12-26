import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { account, alertsFor, budgetFor, fakeServer, renderSignedIn } from '../test/fake'
import { homeAlertHandlers } from '../test/homeAlerts'
import { exampleHorizon, type HorizonChanges } from '../test/horizon'
import { HorizonPage } from './HorizonPage'

const OVERDRAWN = account({ id: 'a', name: 'Everyday', balanceCents: -4_210 })
const LOW = account({ id: 'b', name: 'Spare', balanceCents: 2_000, subtype: 'checking' })
const OVER_LIMIT = account({
  id: 'c',
  name: 'Travel card',
  type: 'credit',
  balanceCents: 620_000,
  creditLimitCents: 600_000,
})
const LOGGED_OUT = {
  id: 'bank',
  status: 'needs_reauth',
  institutionName: 'First Bank',
  liabilities: 'on',
  investments: 'on',
}

async function openHome(
  accounts = [OVERDRAWN],
  connections: unknown[] = [],
  changes: HorizonChanges = {},
) {
  const server = fakeServer({
    get_horizon: () => exampleHorizon(changes),
    get_budget: () => budgetFor([], []),
    list_connections: () => connections,
    ...homeAlertHandlers(alertsFor(accounts)).handlers,
  })
  renderSignedIn(<HorizonPage />, { route: '/horizon' })
  await screen.findByRole('heading', { level: 1 })
  return server
}

const headsUp = () => screen.findByRole('region', { name: 'Heads up' })

describe('what needs the owner on the new Home', () => {
  it('lists the first few, each opening where it is dealt with, and says how many more wait', async () => {
    await openHome([OVERDRAWN, LOW, OVER_LIMIT], [LOGGED_OUT])
    const rows = within(await headsUp()).getAllByRole('link')
    expect(rows).toHaveLength(4)
    expect(rows[0]).toHaveTextContent('Everyday is overdrawn by $42.10.')
    expect(rows[0]).toHaveAttribute('href', '/accounts/a')
    expect(await headsUp()).toHaveTextContent('1 more alert.')
    expect(rows[3]).toHaveAttribute('href', '/inbox')
  })

  it('puts one away on a press', async () => {
    const server = await openHome()
    await userEvent.click(within(await headsUp()).getByRole('button', { name: /^Hide from home/ }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Heads up' })).toBeNull())
    expect(server.actions('hide_home_alert')).toMatchObject([{ kind: 'overdrawn', accountId: 'a' }])
  })

  it('still says so before checking can be seen', async () => {
    await openHome([], [LOGGED_OUT], { now: { cashKnown: false } })
    expect(await headsUp()).toHaveTextContent('First Bank needs you to log in again')
  })

  it('shows nothing when nothing needs them', async () => {
    const server = await openHome([])
    await waitFor(() => expect(server.actions('list_connections')).toHaveLength(1))
    expect(screen.queryByRole('region', { name: 'Heads up' })).toBeNull()
  })
})
