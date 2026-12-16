// Sync now on every screen (SyncButton.tsx and bank/useSyncBanks.ts): hidden
// until a bank is connected, named with when the banks last synced, turning
// while a sync runs, and one sync shared with Settings, Banks.

import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Connection } from '../../api/client'
import { BanksSection } from '../../pages/settings/Banks'
import { fakeServer, holdRequest, renderSignedIn, withBank } from '../../test/fake'
import { newestSync, syncLabel } from '../bank/useSyncBanks'
import { HeaderLinks, SidebarFoot } from './HeaderLinks'

afterEach(() => vi.unstubAllGlobals())

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

/** A connected bank, last synced as given. */
const bank = (id: string, lastSyncedAt: string | null): Connection => ({
  id,
  provider: 'plaid',
  institutionName: 'First Bank',
  status: 'active',
  lastSyncedAt,
  lastError: null,
  accountCount: 1,
  unsharedCount: 0,
  liabilities: null,
  investments: null,
})

function serve(connections: Connection[]) {
  return fakeServer({
    count_notifications: () => ({ unread: 0 }),
    list_connections: () => connections,
    sync_banks: () => [],
  })
}

describe('newestSync and syncLabel', () => {
  it('takes the newest sync across the banks, and none when no bank has synced', () => {
    const older = '2026-12-16T10:00:00.000Z'
    const newer = '2026-12-16T11:30:00.000Z'
    expect(
      newestSync([{ lastSyncedAt: older }, { lastSyncedAt: null }, { lastSyncedAt: newer }]),
    ).toBe(newer)
    expect(newestSync([{ lastSyncedAt: newer }, { lastSyncedAt: older }])).toBe(newer)
    expect(newestSync([{ lastSyncedAt: null }])).toBeNull()
    expect(newestSync([])).toBeNull()
  })

  it('names the button with when the banks last synced, or that they are syncing', () => {
    const now = Date.parse('2026-12-16T12:00:00.000Z')
    expect(syncLabel({ syncing: false, lastSyncedAt: '2026-12-16T11:58:00.000Z' }, now)).toBe(
      'Sync banks, last synced 2 min ago',
    )
    expect(syncLabel({ syncing: false, lastSyncedAt: null }, now)).toBe(
      'Sync banks, last synced never',
    )
    expect(syncLabel({ syncing: true, lastSyncedAt: null }, now)).toBe('Syncing banks')
  })
})

describe("the header's Sync button", () => {
  it('shows nothing without bank keys, or before a bank is connected', async () => {
    serve([])
    renderSignedIn(<HeaderLinks />, { status: withBank })
    await screen.findByRole('link', { name: 'Inbox' })
    expect(screen.queryByRole('button', { name: /Sync banks/ })).not.toBeInTheDocument()
    serve([bank('conn-1', minutesAgo(5))])
    renderSignedIn(<SidebarFoot />)
    expect(screen.queryByRole('button', { name: /Sync banks/ })).not.toBeInTheDocument()
  })

  it('sits before the Inbox, says when the banks last synced, and syncs on a tap', async () => {
    const server = serve([bank('conn-1', minutesAgo(30)), bank('conn-2', minutesAgo(2))])
    renderSignedIn(<HeaderLinks />, { status: withBank })
    const button = await screen.findByRole('button', { name: 'Sync banks, last synced 2 min ago' })
    const more = screen.getByRole('navigation', { name: 'More' })
    const items = [...more.querySelectorAll('a, button')]
    expect(items.map((item) => item.getAttribute('aria-label'))).toEqual([
      'Sync banks, last synced 2 min ago',
      'Inbox',
      'Settings',
    ])
    await userEvent.setup().click(button)
    expect(server.actions('sync_banks')).toEqual([{}])
  })

  it('turns its arrows while a sync runs, and stops when the banks answer', async () => {
    serve([bank('conn-1', minutesAgo(5))])
    const release = holdRequest('/api/actions/sync_banks')
    renderSignedIn(<HeaderLinks />, { status: withBank })
    await userEvent.setup().click(await screen.findByRole('button', { name: /Sync banks/ }))
    const busy = screen.getByRole('button', { name: 'Syncing banks' })
    expect(busy).toBeDisabled()
    expect(busy.querySelector('.sync-icon')).toHaveClass('is-syncing')
    release()
    const done = await screen.findByRole('button', { name: /Sync banks, last synced/ })
    expect(done).toBeEnabled()
    expect(done.querySelector('.sync-icon')).not.toHaveClass('is-syncing')
  })

  it('shares one sync with Settings, Banks: a sync started there shows here too', async () => {
    serve([bank('conn-1', minutesAgo(5))])
    const release = holdRequest('/api/actions/sync_banks')
    renderSignedIn(
      <>
        <HeaderLinks />
        <BanksSection />
      </>,
      { status: withBank },
    )
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sync now' }))
    expect(screen.getByRole('button', { name: 'Syncing banks' })).toBeDisabled()
    release()
    expect(await screen.findByRole('button', { name: /Sync banks, last synced/ })).toBeEnabled()
  })
})

describe("the sidebar's Sync row", () => {
  it('reads Sync now with when the banks last synced under it', async () => {
    const server = serve([bank('conn-1', minutesAgo(5))])
    renderSignedIn(<SidebarFoot />, { status: withBank })
    const row = await screen.findByRole('button', { name: 'Sync banks, last synced 5 min ago' })
    expect(row).toHaveTextContent('Sync nowSynced 5 min ago')
    await userEvent.setup().click(row)
    expect(server.actions('sync_banks')).toEqual([{}])
  })

  it('says it is syncing while a sync runs', async () => {
    serve([bank('conn-1', null)])
    const release = holdRequest('/api/actions/sync_banks')
    renderSignedIn(<SidebarFoot />, { status: withBank })
    await userEvent.setup().click(await screen.findByRole('button', { name: /Sync banks/ }))
    expect(screen.getByRole('button', { name: 'Syncing banks' })).toHaveTextContent('Syncing now')
    release()
    expect(await screen.findByText('Synced never')).toBeInTheDocument()
  })
})
