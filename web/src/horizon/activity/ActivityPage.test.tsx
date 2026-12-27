import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpendingLately } from '../../../../server/src/domain/spendingDays'
import {
  account,
  budgetFor,
  category,
  failing,
  renderSignedIn,
  transaction,
  type Handlers,
} from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { planServer } from '../../test/planning'
import { totalsOf } from '../../test/transactionTotals'
import { ActivityPage } from './ActivityPage'
import type { Totals } from './monthTotals'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const dining = category('Dining')
const groceries = category('Groceries')
const all = [dining, groceries]

/** Dining is for fun, and groceries are essential. */
const LATELY: SpendingLately = {
  today: '2026-11-17',
  by: null,
  categories: [
    { categoryId: dining.id, name: 'Dining', job: 'fun', usualCents: null, usualSmallCents: null },
    {
      categoryId: groceries.id,
      name: 'Groceries',
      job: 'everyday',
      usualCents: null,
      usualSmallCents: null,
    },
  ],
  stretches: [],
}
const coffee = transaction({ id: 't1', date: '2026-11-08', name: 'Bean House', amountCents: 650 })

async function openActivity({
  totals = totalsOf(),
  route = '/spending/activity',
  handlers = {},
}: { totals?: Totals; route?: string; handlers?: Handlers } = {}) {
  const server = planServer({
    get_horizon: () => exampleHorizon(),
    get_spending_lately: () => LATELY,
    get_budget: () => budgetFor(all, []),
    list_categories: () => all,
    list_accounts: () => [account({ id: 'acct', name: 'Blue Card' })],
    list_rules: () => [],
    list_tags: () => [],
    get_trends: () => [],
    top_merchants: () => [],
    list_transactions: () => ({ transactions: [coffee], total: 1 }),
    get_transaction_totals: () => totals,
    ...handlers,
  })
  renderSignedIn(<ActivityPage />, { route })
  await screen.findByRole('heading', { level: 1 })
  return { server, user: userEvent.setup() }
}

const heading = () => screen.getByRole('heading', { level: 1 })
const why = () => document.querySelector('.hz-why')!
const readout = () => screen.getByRole('region', { name: 'Where things stand' })
const lookAtMonth = (value: number) =>
  fireEvent.change(screen.getByRole('slider', { name: 'The month to look at' }), {
    target: { value },
  })

describe('with nothing searched for', () => {
  it('says what went out in the days picked, the biggest of it and an average month', async () => {
    await openActivity()
    expect(heading()).toHaveTextContent('You spent $20 since Nov 1')
    expect(why()).toHaveTextContent('The biggest was Bean House, $7 on Nov 8.')
    expect(why()).toHaveTextContent('An average month is $41.')
  })

  it.each([
    ['30', 'in the last 30 days'],
    ['all', 'in all'],
    ['2026-10', 'in Oct 2026'],
  ])('names the days of ?range=%s', async (range, words) => {
    await openActivity({ route: `/spending/activity?range=${range}` })
    expect(heading()).toHaveTextContent(`You spent $20 ${words}`)
  })

  it('leaves out what it does not know yet', async () => {
    await openActivity({ totals: totalsOf({ biggest: null, averageMonth: null }) })
    expect(why()).toHaveTextContent('')
    expect(screen.queryByText('The dashed line is an average month.')).toBeNull()
  })
})

describe('a search', () => {
  it('leads with what it costs a month and a year, and what it could grow to instead', async () => {
    const { server, user } = await openActivity()
    await user.type(screen.getByRole('searchbox'), 'coffee')
    await waitFor(() =>
      expect(heading()).toHaveTextContent('You spend about $41 a month on “coffee”'),
    )
    expect(why()).toHaveTextContent('That is $492 a year.')
    await waitFor(() =>
      expect(why()).toHaveTextContent(/Invested instead, it could be about \$[\d,]+ by 65/),
    )
    expect(why()).toHaveTextContent('$20 spent in all, in 3 transactions. The biggest was')
    expect(server.actions('get_transaction_totals')).toContainEqual({ search: 'coffee' })
  })

  it('says nothing of retirement before there is a birth year', async () => {
    await openActivity({
      route: '/spending/activity?merchant=t1&merchantName=Bean%20House',
      handlers: { get_horizon: () => exampleHorizon({ later: null }) },
    })
    expect(heading()).toHaveTextContent('You spend about $41 a month at Bean House')
    expect(why()).not.toHaveTextContent('Invested')
  })

  it('suggests investing instead only for what is a choice, never an essential', async () => {
    const { user } = await openActivity({ route: `/spending/activity?category=${dining.id}` })
    expect(heading()).toHaveTextContent('You spend about $41 a month on Dining')
    await waitFor(() => expect(why()).toHaveTextContent('Invested instead'))
    await user.click(screen.getByRole('button', { name: 'Category: Dining' }))
    await user.click(await screen.findByRole('button', { name: /Groceries/ }))
    await waitFor(() => expect(heading()).toHaveTextContent('on Groceries'))
    expect(why()).not.toHaveTextContent('Invested')
  })

  it('reads as money in when that is what it finds', async () => {
    const months = totalsOf().months.map((month) => ({
      ...month,
      spentCents: 0,
      incomeCents: 500_000,
    }))
    await openActivity({
      route: '/spending/activity?account=acct',
      totals: totalsOf({
        months,
        total: { spentCents: 0, incomeCents: 250_000, count: 1 },
        biggest: null,
        averageMonth: { spentCents: 0, incomeCents: 500_000 },
      }),
    })
    await waitFor(() =>
      expect(heading()).toHaveTextContent('About $5,000 a month comes in with Blue Card'),
    )
    expect(why()).toHaveTextContent('$2,500 came in since Nov 1, in 1 transaction.')
    expect(why()).not.toHaveTextContent('Invested')
    expect(readout()).toHaveTextContent('Came in$5,000')
  })

  it('gives what it has with no average to speak of', async () => {
    const route = '/spending/activity?tag=trip'
    await openActivity({ route, totals: totalsOf({ averageMonth: null }) })
    expect(heading()).toHaveTextContent('$20 spent tagged trip since Nov 1')
  })

  it('says when money only came back', async () => {
    const none = { spentCents: 0, incomeCents: 0 }
    const route = '/spending/activity?tag=trip'
    const back = { spentCents: -3_000, incomeCents: 0, count: 1 }
    const months = totalsOf().months.map((month) => ({ ...month, ...none }))
    await openActivity({ route, totals: totalsOf({ total: back, months, averageMonth: none }) })
    expect(heading()).toHaveTextContent('$30 back tagged trip since Nov 1')
  })

  it('says when nothing is found', async () => {
    const none = { spentCents: 0, incomeCents: 0 }
    const months = totalsOf().months.map((month) => ({ ...month, ...none, count: 0 }))
    await openActivity({
      route: '/spending/activity?tag=yacht',
      totals: totalsOf({ total: { ...none, count: 0 }, biggest: null, months, averageMonth: none }),
    })
    expect(heading()).toHaveTextContent('Nothing tagged yacht since Nov 1')
  })
})

describe('moving along the months', () => {
  it('starts on the running one, and sets a whole one against the average', async () => {
    await openActivity()
    expect(readout()).toHaveTextContent(
      'Nov 2026Spent$20Average$416 transactions so far this month.',
    )
    lookAtMonth(10)
    expect(readout()).toHaveTextContent('Oct 2026Spent$55Average$41Over average$14')
    lookAtMonth(9)
    expect(readout()).toHaveTextContent('Under average$1')
  })

  it('lists only the month looked at, and goes back', async () => {
    const { server, user } = await openActivity()
    lookAtMonth(10)
    await user.click(screen.getByRole('button', { name: 'List only Oct 2026' }))
    await waitFor(() =>
      expect(server.actions('list_transactions')).toContainEqual(
        expect.objectContaining({ start: '2026-10-01', end: '2026-10-31' }),
      ),
    )
    expect(screen.getByRole('button', { name: 'Dates: Oct 2026' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back to this period' }))
    expect(screen.getByRole('button', { name: 'Dates: This period' })).toBeInTheDocument()
  })

  it('opens on the month in the address', async () => {
    await openActivity({ route: '/spending/activity?range=2026-10' })
    expect(readout()).toHaveTextContent('Oct 2026')
  })
})

describe('the rest of the page', () => {
  it('keeps the list and its sheets, adding, the periods and the rules', async () => {
    const { user } = await openActivity()
    const list = screen.getByRole('region', { name: 'Transaction list' })
    await user.click(await within(list).findByRole('button', { name: /Bean House/ }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Bean House')
    expect(screen.getByRole('button', { name: 'Add or import' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('complementary', { name: 'Over time and rules' })).getByText(
        'Your rules',
      ),
    ).toBeInTheDocument()
  })

  it('says why when it could not add them up, and still lists them', async () => {
    planServer({
      get_spending_lately: () => LATELY,
      get_budget: () => budgetFor(all, []),
      list_categories: () => all,
      list_rules: () => [],
      list_tags: () => [],
      get_trends: () => [],
      top_merchants: () => [],
      list_transactions: () => ({ transactions: [coffee], total: 1 }),
      get_transaction_totals: failing('Try again.'),
    })
    renderSignedIn(<ActivityPage />, { route: '/spending/activity' })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leeway couldn’t add these up just now. Try again.',
    )
    expect(await screen.findByRole('button', { name: /Bean House/ })).toBeInTheDocument()
  })
})
