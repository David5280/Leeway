// The reconnect a login needs to share card details, asked for where those details would show.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Connection } from '../../api/client'
import { fakeServer, renderSignedIn, withBank } from '../../test/fake'
import { ShareDetailsPrompt } from './ShareDetailsPrompt'

// Plaid's window cannot open in jsdom; this stand-in opens at once and hands back a token.
vi.mock('react-plaid-link', () => ({
  usePlaidLink: (config: { onSuccess: (publicToken: string, metadata: unknown) => void }) => ({
    open: () => config.onSuccess('public-sandbox-token', { institution: null, accounts: [] }),
    ready: true,
  }),
}))

function connection(fields: Partial<Connection> & Pick<Connection, 'id'>): Connection {
  return {
    provider: 'plaid',
    institutionName: 'First Bank',
    status: 'active',
    lastSyncedAt: null,
    lastError: null,
    accountCount: 2,
    unsharedCount: 0,
    liabilities: null,
    investments: null,
    ...fields,
  }
}

const chase = connection({
  id: 'conn-chase',
  institutionName: 'Chase',
  liabilities: 'needs_consent',
})
const credit = connection({
  id: 'conn-cu',
  institutionName: 'Credit Union',
  liabilities: 'needs_consent',
})
const shared = connection({ id: 'conn-shared', liabilities: 'shared' })
// A broken login is fixed first, from Banks; this card does not ask over it.
const broken = connection({
  id: 'conn-broken',
  status: 'needs_reauth',
  liabilities: 'needs_consent',
})

function serve(list: Connection[]) {
  return fakeServer({
    list_connections: () => list,
    create_link_token: () => ({ linkToken: 'link-sandbox' }),
    bank_reconnected: () => ({ ok: true }),
  })
}

const card = async () => within(await screen.findByRole('region', { name: 'Card due dates' }))

describe('ShareDetailsPrompt', () => {
  it('asks each login waiting on it to reconnect, and reconnects in update mode', async () => {
    const server = serve([chase, shared, broken])
    renderSignedIn(<ShareDetailsPrompt detail="liabilities" />, { status: withBank })
    const prompt = await card()
    expect(
      prompt.getByText('Reconnect Chase once to bring in card due dates, minimums and rates.'),
    ).toBeVisible()
    expect(prompt.queryByText(/First Bank/)).toBeNull()
    expect(prompt.getAllByRole('button')).toHaveLength(1)
    await userEvent.setup().click(prompt.getByRole('button', { name: 'Reconnect Chase' }))
    await waitFor(() =>
      expect(server.actions('bank_reconnected')).toEqual([{ connectionId: 'conn-chase' }]),
    )
    // Plain update mode: Plaid asks only for the added consent, and the accounts stay as chosen.
    expect(server.actions('create_link_token')).toEqual([{ connectionId: 'conn-chase' }])
  })

  it('asks only for the logins given, as a card page does for its own bank', async () => {
    serve([chase, credit])
    renderSignedIn(<ShareDetailsPrompt detail="liabilities" connectionIds={['conn-cu']} />, {
      status: withBank,
    })
    const prompt = await card()
    expect(prompt.getByRole('button', { name: 'Reconnect Credit Union' })).toBeVisible()
    expect(prompt.queryByText(/Chase/)).toBeNull()
  })

  it('shows nothing once every login shares its details', async () => {
    const server = serve([shared])
    renderSignedIn(<ShareDetailsPrompt detail="liabilities" />, { status: withBank })
    await waitFor(() => expect(server.actions('list_connections')).toHaveLength(1))
    expect(screen.queryByRole('region', { name: 'Card due dates' })).toBeNull()
  })

  it('shows nothing, and asks the server nothing, without bank keys', () => {
    const server = serve([chase])
    renderSignedIn(<ShareDetailsPrompt detail="liabilities" />)
    expect(screen.queryByRole('region', { name: 'Card due dates' })).toBeNull()
    expect(server.actions('list_connections')).toEqual([])
  })
})
