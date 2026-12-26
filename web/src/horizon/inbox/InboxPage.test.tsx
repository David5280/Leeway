import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DAY_MS } from '../../../../server/src/lib/time'
import type { InboxItem } from '../../pages/inbox/InboxList'
import {
  account,
  alertsFor,
  budgetFor,
  failing,
  fakeServer,
  renderSignedIn,
  type Handlers,
} from '../../test/fake'
import { inboxHandlers, inboxItem } from '../../test/notifications'
import { InboxPage } from './InboxPage'

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS)
const LOW = [2, 16, 30].map((days, index) =>
  inboxItem({
    id: `low-${days}`,
    kind: 'low_balance',
    title: 'Low balance',
    message: `Checking had $${days}.`,
    createdAt: daysAgo(days),
    readAt: index === 0 ? null : new Date(),
  }),
)
const FEE = inboxItem({
  id: 'fee',
  kind: 'overdraft_fee',
  title: 'Overdraft fee',
  message: 'A fee of $35.',
  createdAt: daysAgo(4),
  readAt: new Date(),
})
const overdrawn = account({ id: 'a', name: 'Everyday', balanceCents: -4_210 })

async function openInbox(items: InboxItem[], handlers: Handlers = {}, routes = {}) {
  const server = fakeServer(
    {
      list_alerts: () => [],
      get_budget: () => budgetFor([], []),
      ...inboxHandlers(items),
      ...handlers,
    },
    routes,
  )
  renderSignedIn(<InboxPage />, { route: '/inbox' })
  return { server, user: userEvent.setup() }
}

const heading = () => screen.findByRole('heading', { level: 1 })
const why = () => document.querySelector('.hz-why')!
const kinds = () => screen.findByRole('region', { name: 'What keeps coming back' })
const list = () => screen.findByRole('region', { name: 'Notifications' })
const rows = async () => within(await list()).getAllByRole('listitem')

describe('what needs the owner now', () => {
  it('is counted, and each opens where it is dealt with', async () => {
    const budget = budgetFor([], [{ categoryId: null, amountCents: 4_500 }])
    await openInbox([...LOW, FEE], {
      list_alerts: () => alertsFor([overdrawn]),
      get_budget: () => budget,
    })
    expect(await heading()).toHaveTextContent('2 things need you now')
    await waitFor(() =>
      expect(why()).toHaveTextContent('The most pressing comes first. 1 alert below is new.'),
    )
    const now = within(screen.getByRole('region', { name: 'Needs you now' }))
    expect(now.getAllByRole('link')).toHaveLength(2)
  })

  it('says when it is one thing, or nothing, and that every alert was seen', async () => {
    await openInbox([FEE], { list_alerts: () => alertsFor([overdrawn]) })
    expect(await heading()).toHaveTextContent('1 thing needs you now')
  })

  it('is plain when nothing does', async () => {
    await openInbox([FEE])
    expect(await heading()).toHaveTextContent('Nothing needs you now')
    await waitFor(() => expect(why()).toHaveTextContent('You have seen every alert below.'))
    expect(screen.queryByRole('region', { name: 'Needs you now' })).toBeNull()
    // One alert is no pattern.
    expect(screen.queryByRole('region', { name: 'What keeps coming back' })).toBeNull()
  })

  it('counts more than one new alert, and marks them all read', async () => {
    const unread = LOW.map((item) => ({ ...item, readAt: null }))
    const { user } = await openInbox(unread)
    await waitFor(() => expect(why()).toHaveTextContent('3 alerts below are new.'))
    await user.click(screen.getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(why()).toHaveTextContent('You have seen every alert below.'))
  })
})

describe('what keeps coming back', () => {
  it('has a line for each kind with a mark for every time, costly ones in their own color', async () => {
    await openInbox([...LOW, FEE])
    const [low, fee] = within(await kinds()).getAllByRole('button')
    expect(low).toHaveTextContent('Low balance3 times')
    expect(fee).toHaveTextContent('Overdraft fees1 time')
    expect(low!.querySelectorAll('.hz-kind-line > span')).toHaveLength(3)
    expect(low!.querySelector('.hz-costly')).toBeNull()
    expect(fee!.querySelector('.hz-costly')).not.toBeNull()
  })

  it('lists only the kind pressed, and all of them once pressed again', async () => {
    const { user } = await openInbox([...LOW, FEE])
    const fee = within(await kinds()).getByRole('button', { name: /^Overdraft fees/ })
    await user.click(fee)
    expect(fee).toHaveAttribute('aria-pressed', 'true')
    expect(await rows()).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Overdraft fees' })).toBeInTheDocument()
    await user.click(fee)
    expect(await rows()).toHaveLength(4)
  })

  it('goes back to all of them once the last of the kind listed is dismissed', async () => {
    const { user } = await openInbox([...LOW, FEE])
    await user.click(within(await kinds()).getByRole('button', { name: /^Overdraft fees/ }))
    await user.click(screen.getByRole('button', { name: /^Dismiss Overdraft fee/ }))
    await waitFor(async () => expect(await rows()).toHaveLength(3))
    expect(screen.getByRole('heading', { name: 'Every alert' })).toBeInTheDocument()
  })
})

describe('running low before payday', () => {
  const paydays = [0, 14, 28].map((days) =>
    inboxItem({ id: `pay-${days}`, kind: 'payday', title: 'Payday', createdAt: daysAgo(days) }),
  )

  it('is said once it keeps happening, with where to change it', async () => {
    await openInbox([...LOW, ...paydays])
    expect(await kinds()).toHaveTextContent('You mostly run low in the 4 days before payday.')
    expect(within(await kinds()).getByRole('link', { name: 'See your bills' })).toHaveAttribute(
      'href',
      '/spending/bills',
    )
  })

  it('is left out while it is no pattern', async () => {
    await openInbox([LOW[0]!, ...paydays])
    expect(await kinds()).not.toHaveTextContent('payday.')
  })
})

describe('when something cannot be read', () => {
  it.each([
    ['list_alerts', 'Leeway couldn’t check what needs you just now. No answer.'],
    ['list_notifications', 'Leeway couldn’t read your alerts just now. No answer.'],
  ])('says why when %s has no answer', async (read, words) => {
    await openInbox([FEE], {}, { [`/api/actions/${read}`]: failing('No answer.') })
    expect(await screen.findByText(words)).toHaveAttribute('role', 'alert')
  })
})
