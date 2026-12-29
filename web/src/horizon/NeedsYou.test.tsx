import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { account, alertsFor, budgetFor, fakeServer, renderSignedIn } from '../test/fake'
import { homeAlertHandlers } from '../test/homeAlerts'
import { exampleHorizon, type HorizonChanges } from '../test/horizon'
import type { SpendingLimit } from '../lib/spendingLimit'
import { planLimit } from '../test/limit'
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
  limit: SpendingLimit | null = null,
) {
  const server = fakeServer({
    get_horizon: () => exampleHorizon(changes),
    get_budget: () => budgetFor([], []),
    list_connections: () => connections,
    get_spending_limit: () => limit,
    ...homeAlertHandlers(alertsFor(accounts)).handlers,
  })
  renderSignedIn(<HorizonPage />)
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

  it('says when the spending money will not last to payday, and what a day less does', async () => {
    // $400 of $600 gone by the 5th day, and $900 by the end at the usual pace.
    const short = planLimit([8_000, 16_000, 24_000, 32_000, 40_000], { projectedCents: 90_000 })
    await openHome([], [], {}, short)
    const row = within(await headsUp()).getByRole('link')
    expect(row).toHaveTextContent("this paycheck's spending money runs out around Nov 21.")
    expect(row).toHaveTextContent('About $30 a day less makes it last through Nov 26.')
    expect(row).toHaveAttribute('href', '/spending')
  })

  it('shows nothing when nothing needs them', async () => {
    const server = await openHome([])
    await waitFor(() => expect(server.actions('list_connections')).toHaveLength(1))
    expect(screen.queryByRole('region', { name: 'Heads up' })).toBeNull()
  })
})
