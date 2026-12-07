// The Wealth tab's overview in the map's order: net worth and its trend
// lead, then what it is made of, with Wealth's sections beside it. The
// accounts are on Home (widgets/accountList.test.tsx), so Wealth lists none
// of its own.

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { server, everyAccount } from '../test/accounts'
import { renderSignedIn } from '../test/fake'
import { worthPoint } from '../test/worth'
import { paths, SCREEN_ROUTES } from '../routes'
import { Wealth } from './Wealth'

beforeEach(() => {
  // Pinned, so the trend's start reads the same whenever this runs.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Wealth's sections, broadest first, by the page each one opens. */
const SECTIONS = [
  ['Overview', SCREEN_ROUTES.wealth],
  ['Saving', SCREEN_ROUTES.savings],
  ['Debts', SCREEN_ROUTES.debts],
  ['Retirement', SCREEN_ROUTES.retirement],
  ['Own and owe', SCREEN_ROUTES.owned],
  ['Idle cash', SCREEN_ROUTES.idleCash],
] as const

/** Net worth up $1,200 since June, with $300 owed on the card. */
const worth = () => ({
  assetsCents: 1_150_000,
  liabilitiesCents: 30_000,
  netWorthCents: 1_120_000,
  history: [
    worthPoint('2026-06-01', 1_000_000, 30_000),
    worthPoint('2026-11-17', 1_120_000, 30_000),
  ],
  historyStart: '2026-06-01',
  estimatedBefore: null,
})

/** Wealth at `route`, with a stand-in for each page it opens. */
function renderWealth(route: string = paths.wealth(), accounts = everyAccount) {
  server(accounts, { get_net_worth: worth })
  return renderSignedIn(
    <Routes>
      <Route path={SCREEN_ROUTES.wealth} element={<Wealth />} />
      <Route path={SCREEN_ROUTES.account} element={<p>One account&apos;s page</p>} />
      {SECTIONS.slice(1).map(([label, path]) => (
        <Route key={path} path={path} element={<p>{`${label} page`}</p>} />
      ))}
    </Routes>,
    { route },
  )
}

/** Whether `first` comes before `second` on the page. */
const before = (first: HTMLElement, second: HTMLElement) =>
  first.compareDocumentPosition(second) === Node.DOCUMENT_POSITION_FOLLOWING

describe('Wealth', () => {
  it('reads top to bottom as the map says: net worth, its trend, then what it is made of', async () => {
    renderWealth()
    const title = screen.getByRole('heading', { level: 1, name: 'Wealth' })
    const lead = await screen.findByRole('region', { name: 'Net worth' })
    const trend = screen.getByRole('region', { name: 'Net worth over time' })
    const makeup = await screen.findByRole('region', { name: "What it's made of" })
    expect(before(title, lead)).toBe(true)
    expect(before(lead, trend)).toBe(true)
    expect(before(trend, makeup)).toBe(true)
    // Each feature has one home: these are sections of their own, and the accounts on Home.
    expect(screen.queryByRole('region', { name: 'Savings rate' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Entered by you' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Accounts' })).not.toBeInTheDocument()
  })

  it('leads with net worth, what is owned less owed, and whether it is growing', async () => {
    renderWealth()
    expect(await screen.findByRole('region', { name: 'Net worth' })).toHaveTextContent(
      'Net worth$11,200$11,500 owned, less $300 owed',
    )
    const trend = screen.getByRole('region', { name: 'Net worth over time' })
    expect(trend).toHaveTextContent('Is your net worth growing?')
    expect(trend).toHaveTextContent('Up $1,200 since Jun 2026')
  })

  it('shows what is owned and owed by kind of account, and what that comes to', async () => {
    renderWealth()
    const makeup = await screen.findByRole('region', { name: "What it's made of" })
    expect(makeup).toHaveTextContent(
      '78% of what you own is in savings. What you owe comes to 3% of it.',
    )
    expect(makeup).toHaveTextContent('What you own$11,500Savings78%$9,000Checking22%$2,500')
    expect(makeup).toHaveTextContent('What you owe$300Credit cards100%$300')
  })

  it('shows only the side that has something on it', async () => {
    renderWealth(
      paths.wealth(),
      everyAccount.filter((one) => one.type === 'depository'),
    )
    const makeup = await screen.findByRole('region', { name: "What it's made of" })
    expect(makeup).toHaveTextContent('What you own')
    expect(makeup).not.toHaveTextContent('What you owe$')
  })

  it('leaves out what it is made of before any account has a balance', async () => {
    renderWealth(paths.wealth(), [])
    expect(await screen.findByRole('region', { name: 'Net worth' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: "What it's made of" })).not.toBeInTheDocument()
  })

  it('offers its sections, broadest first, the overview lit', () => {
    renderWealth()
    const nav = within(screen.getByRole('navigation', { name: 'Wealth sections' }))
    expect(
      nav.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual(SECTIONS.map(([label, path]) => [label, path]))
    expect(nav.getByRole('link', { current: 'page' })).toHaveTextContent('Overview')
  })

  it.each(SECTIONS.slice(1))('opens %s from its section', async (label) => {
    renderWealth()
    const nav = within(screen.getByRole('navigation', { name: 'Wealth sections' }))
    await userEvent.click(nav.getByRole('link', { name: label }))
    expect(await screen.findByText(`${label} page`)).toBeInTheDocument()
  })

  it('sends an old link that picked one account to that account’s page', async () => {
    renderWealth(`${paths.wealth()}?select=${everyAccount[1]!.id}`)
    expect(await screen.findByText("One account's page")).toBeInTheDocument()
  })
})
