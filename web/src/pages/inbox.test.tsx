// The inbox: what needs the owner now on top, then alerts as they happened,
// opened, read and dismissed, then what Leeway watches for.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withoutItem } from '../api/dismissNotification'
import {
  account,
  alertsFor,
  budgetFor,
  failing,
  fakeServer,
  holdRequest,
  renderSignedIn,
} from '../test/fake'
import { homeAlertHandlers } from '../test/homeAlerts'
import { inboxHandlers, inboxItem } from '../test/notifications'
import { Inbox } from './Inbox'
import type { InboxItem } from './inbox/InboxList'
import { AlertsWidget } from '../widgets/Alerts'

afterEach(() => vi.unstubAllGlobals())

const overdrawn = inboxItem({ id: 'n1', title: 'Overdrawn', message: 'Test Everyday is at -$40.' })
const bill = inboxItem({
  id: 'n2',
  kind: 'bill_due',
  title: 'Bill due soon',
  message: 'Rent is due tomorrow.',
  link: '/spending/bills',
  readAt: new Date(),
  createdAt: new Date(Date.now() - 3 * 3_600_000),
})
const cleared = inboxItem({
  id: 'n3',
  kind: 'low_balance',
  title: 'Low balance',
  resolvedAt: new Date(),
  readAt: new Date(),
})

/** Quiet answers for Needs you now, so only the earlier alerts have anything to say. */
const nothingNow = { list_alerts: () => [], get_budget: () => budgetFor([], []) }

function renderInbox(items: InboxItem[], routes: Record<string, () => Response> = {}) {
  const server = fakeServer({ ...nothingNow, ...inboxHandlers(items) }, routes)
  renderSignedIn(
    <Routes>
      <Route path="/inbox" element={<Inbox />} />
      <Route path="*" element={<p>Somewhere else</p>} />
    </Routes>,
    { route: '/inbox' },
  )
  return server
}

const list = () => screen.getByRole('region', { name: 'Notifications' })

describe('Inbox', () => {
  it('lists alerts, newest first as sent, marking the unread and the cleared', async () => {
    renderInbox([overdrawn, bill, cleared])
    const rows = await within(list()).findAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('Unread: Overdrawn')
    expect(rows[0]).toHaveTextContent('Test Everyday is at -$40.')
    expect(rows[0]).toHaveTextContent('5 min ago')
    expect(rows[0]).toHaveClass('unread')
    expect(rows[1]).not.toHaveTextContent('Unread')
    expect(rows[1]).toHaveTextContent('3 h ago')
    expect(within(rows[2]!).getByText('Cleared')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settings, then Notifications' })).toHaveAttribute(
      'href',
      '/settings/notifications',
    )
  })

  it('puts what needs the owner now above everything earlier, and explains what is watched', async () => {
    renderInbox([overdrawn])
    await within(list()).findAllByRole('listitem')
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings.slice(0, 2)).toEqual(['Needs you now', 'Earlier'])
    const now = screen.getByRole('region', { name: 'Needs you now' })
    // Compares where the two cards sit in the page: now comes first.
    expect(now.compareDocumentPosition(list()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const watched = screen.getByRole('region', { name: 'About alerts' })
    expect(
      within(watched)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual([
      'Low balance',
      'Overdrawn',
      'Over the limit',
      'Bank fees',
      'Bill changes',
      'Price rises',
      'Charged twice',
    ])
    expect(watched).toHaveTextContent('Checking under $100, or the amount you set')
    expect(watched).toHaveTextContent('Off its usual amount by 10% and $3')
    expect(screen.getByRole('link', { name: 'Settings, then Accounts' })).toHaveAttribute(
      'href',
      '/settings/accounts',
    )
  })

  it('puts its own fresh count on the bell, which may have asked before the inbox caught up', async () => {
    fakeServer({
      ...nothingNow,
      ...inboxHandlers([overdrawn, bill]),
      count_notifications: () => ({ unread: 0 }),
    })
    renderSignedIn(<Inbox />, { route: '/inbox' })
    expect(await screen.findByRole('link', { name: 'Inbox, 1 unread' })).toBeVisible()
  })

  it('says so when there is nothing', async () => {
    renderInbox([])
    expect(
      await screen.findByText('Nothing earlier. Alerts show here as they happen.'),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument()
  })

  it('marks everything read at once', async () => {
    const server = renderInbox([overdrawn, bill])
    await userEvent.click(await screen.findByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(server.actions('mark_notifications_read')).toEqual([{}]))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument(),
    )
    expect(list()).not.toHaveTextContent('Unread')
  })

  it('opens an alert on its screen, marking it read', async () => {
    const server = renderInbox([overdrawn])
    const open = await screen.findByRole('link', {
      name: 'Open Overdrawn: Test Everyday is at -$40.',
    })
    expect(open).toHaveAttribute('href', '/alerts')
    await userEvent.click(open)
    expect(await screen.findByText('Somewhere else')).toBeVisible()
    await waitFor(() =>
      expect(server.actions('mark_notifications_read')).toEqual([{ ids: ['n1'] }]),
    )
  })

  it('opens a read alert without marking it again', async () => {
    const server = renderInbox([bill])
    await userEvent.click(
      await screen.findByRole('link', { name: 'Open Bill due soon: Rent is due tomorrow.' }),
    )
    expect(await screen.findByText('Somewhere else')).toBeVisible()
    expect(server.actions('mark_notifications_read')).toEqual([])
  })

  it('dismisses an alert', async () => {
    const server = renderInbox([overdrawn, bill])
    await userEvent.click(
      await screen.findByRole('button', { name: 'Dismiss Bill due soon: Rent is due tomorrow.' }),
    )
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(1))
    expect(server.actions('dismiss_notification')).toEqual([{ id: 'n2' }])
  })

  it('takes a dismissed alert off the home screen too, at once', async () => {
    const everyday = account({ id: 'a', name: 'Everyday', balanceCents: -4000 })
    const home = homeAlertHandlers(alertsFor([everyday]))
    const inbox = inboxHandlers([overdrawn])
    const server = fakeServer({
      ...nothingNow,
      list_connections: () => [],
      ...inbox,
      ...home.handlers,
      // The server puts a dismissed alert away from home as well.
      dismiss_notification: (input) => (
        home.hide({ kind: 'overdrawn', accountId: 'a' }),
        inbox.dismiss_notification!(input)
      ),
    })
    // Both on one screen, as the home list stays cached while the inbox is open.
    renderSignedIn(
      <>
        <AlertsWidget budget={budgetFor([], [])} />
        <Inbox />
      </>,
      { route: '/inbox' },
    )
    expect(await screen.findByRole('region', { name: 'Heads up' })).toBeVisible()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Dismiss Overdrawn: Test Everyday is at -$40.' }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Heads up' })).not.toBeInTheDocument(),
    )
    expect(server.actions('list_home_alerts')).toHaveLength(2)
  })

  it('takes the row and its unread count away before the server answers', async () => {
    const server = renderInbox([overdrawn, bill])
    expect(await screen.findByRole('link', { name: 'Inbox, 1 unread' })).toBeVisible()
    const release = holdRequest('/api/actions/dismiss_notification')
    await userEvent.click(
      screen.getByRole('button', { name: 'Dismiss Overdrawn: Test Everyday is at -$40.' }),
    )
    // Still unanswered, yet the row and the count are gone.
    const rows = within(list()).getAllByRole('listitem')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Bill due soon')
    expect(screen.getByRole('link', { name: 'Inbox' })).toBeVisible()
    release()
    await waitFor(() => expect(server.actions('dismiss_notification')).toEqual([{ id: 'n1' }]))
    expect(within(list()).getAllByRole('listitem')).toHaveLength(1)
  })

  it('puts a row back and says why when the server refuses', async () => {
    renderInbox([overdrawn, bill], {
      '/api/actions/dismiss_notification': failing('Notification not found', 404),
    })
    await userEvent.click(
      await screen.findByRole('button', { name: 'Dismiss Overdrawn: Test Everyday is at -$40.' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not dismiss Overdrawn. Notification not found',
    )
    const rows = within(list()).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Unread: Overdrawn')
    expect(screen.getByRole('link', { name: 'Inbox, 1 unread' })).toBeVisible()
  })

  it('still says why when the refused row was the only one', async () => {
    renderInbox([overdrawn], {
      '/api/actions/dismiss_notification': failing('Notification not found', 404),
    })
    await userEvent.click(
      await screen.findByRole('button', { name: 'Dismiss Overdrawn: Test Everyday is at -$40.' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Notification not found')
    expect(await within(list()).findAllByRole('listitem')).toHaveLength(1)
  })

  it('names what each row is about on its buttons, so two alike read apart', async () => {
    const savings = inboxItem({ id: 'n4', title: 'Overdrawn', message: 'Savings is at -$5.' })
    renderInbox([overdrawn, savings])
    expect(
      await screen.findByRole('link', { name: 'Open Overdrawn: Savings is at -$5.' }),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Dismiss Overdrawn: Test Everyday is at -$40.' }),
    ).toBeVisible()
  })

  it('shows a cleared alert not yet read as unread, counts it, and offers Mark all read', async () => {
    const unreadCleared = { ...cleared, readAt: null }
    renderInbox([unreadCleared])
    const [row] = await within(list()).findAllByRole('listitem')
    expect(row).toHaveClass('unread')
    expect(row).toHaveTextContent('Unread: Low balance')
    expect(within(row!).getByText('Cleared')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Inbox, 1 unread' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(row).not.toHaveClass('unread'))
  })

  it('says why the inbox could not load', async () => {
    renderInbox([], { '/api/actions/list_notifications': failing('The server is down', 500) })
    expect(await screen.findByText(/The server is down/)).toBeVisible()
  })
})

describe('withoutItem', () => {
  const inbox = { items: [overdrawn, bill], unread: 1 }

  it('counts one fewer unread only when the one taken was unread', () => {
    expect(withoutItem(inbox, 'n1')).toEqual({ items: [bill], unread: 0 })
    expect(withoutItem(inbox, 'n2')).toEqual({ items: [overdrawn], unread: 1 })
  })

  it('leaves the inbox as it was for a notification it does not hold', () => {
    expect(withoutItem(inbox, 'gone')).toEqual(inbox)
  })
})
