// The app's old addresses (OldAddresses.tsx): each one lands on its screen's
// new home, keeping its query and hash, and replaces itself in the history.

import { screen } from '@testing-library/react'
import { Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OLD_ROUTES, SCREEN_ROUTES } from '../routes'
import { renderPlain } from '../test/fake'
import { Moved, NEW_HOMES, useSelectedAccount } from './OldAddresses'

afterEach(() => vi.unstubAllGlobals())

/** Shows where the router landed, as the address bar would, and how it got there. */
function Landed() {
  const { pathname, search, hash } = useLocation()
  return (
    <>
      <output aria-label="Address">{pathname + search + hash}</output>
      <output aria-label="Arrived by">{useNavigationType()}</output>
    </>
  )
}

/**
 * The old addresses, each sent on as the app sends it, beside the screens,
 * which land, so a screen under an old pattern (like /plan/pay under
 * /plan/:section) wins over it as it does in the app.
 */
function renderOld(route: string) {
  const names = Object.keys(OLD_ROUTES) as (keyof typeof OLD_ROUTES)[]
  return renderPlain(
    <Routes>
      {names.map((name) => (
        <Route key={name} path={OLD_ROUTES[name]} element={<Moved to={NEW_HOMES[name]} />} />
      ))}
      {Object.values(SCREEN_ROUTES).map((path) => (
        <Route key={path} path={path} element={<Landed />} />
      ))}
      <Route path="*" element={<Landed />} />
    </Routes>,
    route,
  )
}

const address = () => screen.getByLabelText('Address').textContent

describe('an old address', () => {
  it.each([
    ['/accounts', '/'],
    // Home sends a link that picked one account on to its page.
    ['/accounts?select=acct-1', '/?select=acct-1'],
    ['/wealth/accounts/acct-1', '/accounts/acct-1'],
    ['/wealth/accounts/a%20b', '/accounts/a%20b'],
    ['/wealth/accounts/acct-1?range=all#recent', '/accounts/acct-1?range=all#recent'],
    ['/wealth/compare', '/accounts/compare'],
    ['/transactions', '/spending/activity'],
    [
      '/transactions?account=acct-1&range=all&merchant=tx-9',
      '/spending/activity?account=acct-1&range=all&merchant=tx-9',
    ],
    ['/transactions?category=uncategorized', '/spending/activity?category=uncategorized'],
    ['/transactions/import', '/spending/activity/import'],
    ['/budgets', '/spending'],
    ['/budgets/cat-1', '/spending/cat-1'],
    ['/plan/payday', '/plan'],
    ['/plan/bills', '/spending/bills'],
    ['/plan/bills?bill=bill-1', '/spending/bills?bill=bill-1'],
    ['/plan/goals', '/plan'],
    [
      '/plan/goals?new=purchase&name=Gala&by=2026-12-10',
      '/plan?new=purchase&name=Gala&by=2026-12-10',
    ],
    ['/plan/debts', '/plan/cards'],
    ['/plan/net-worth', '/wealth'],
    ['/plan/retirement', '/wealth/retirement'],
    ['/plan/ahead', '/spending/bills'],
    ['/plan/somewhere', '/plan'],
    ['/plan/toString', '/plan'],
    ['/trips/2026-12-10/2026-12-14', '/plan/trips/2026-12-10/2026-12-14'],
    ['/customize', '/settings'],
    ['/customize/banks', '/settings/banks'],
    ['/alerts', '/inbox'],
    ['/payday/bills', '/spending/bills'],
    ['/payday/bills?bill=bill-1', '/spending/bills?bill=bill-1'],
    ['/payday', '/plan'],
    ['/payday/pay', '/plan'],
    ['/payday/six-weeks', '/spending/bills'],
    ['/goals', '/plan'],
    ['/goals?new=purchase&name=Gift', '/plan?new=purchase&name=Gift'],
    ['/goals/trips/2026-12-10/2026-12-14', '/plan/trips/2026-12-10/2026-12-14'],
    ['/spending/subscriptions', '/spending/bills'],
    ['/spending/subscriptions?bill=bill-1', '/spending/bills?bill=bill-1'],
    ['/spending/merchants', '/spending/activity'],
    ['/plan/six-weeks', '/spending/bills'],
    ['/wealth/debts', '/plan/cards'],
    ['/wealth/idle-cash', '/wealth'],
    ['/spending/merchants?period=-2', '/spending/activity?period=-2'],
    // The pages folded into the 8-page map land on the page that holds them now.
    ['/spending/budgets', '/spending'],
    ['/spending/budgets?period=-1', '/spending?period=-1'],
    ['/spending/forecast', '/spending/bills'],
    ['/spending/over-time?period=-2', '/spending/activity?period=-2'],
    ['/plan/pay', '/plan'],
    ['/wealth/owned', '/wealth'],
    ['/wealth/savings', '/wealth'],
  ])('%s lands on %s', (old, expected) => {
    renderOld(old)
    expect(address()).toBe(expected)
  })

  it('keeps its hash along with its query', () => {
    renderOld('/plan/bills?bill=bill-1#rent')
    expect(address()).toBe('/spending/bills?bill=bill-1#rent')
    renderOld('/customize/budgeting?from=email#region')
    expect(screen.getAllByLabelText('Address').at(-1)).toHaveTextContent(
      '/settings/budgeting?from=email#region',
    )
  })

  it('replaces itself, so Back never returns to it', () => {
    renderOld('/budgets/cat-1')
    expect(screen.getByLabelText('Arrived by')).toHaveTextContent('REPLACE')
  })

  it('has a new home for every old address', () => {
    expect(Object.keys(NEW_HOMES).sort()).toEqual(Object.keys(OLD_ROUTES).sort())
  })
})

describe('an old link that picked one account', () => {
  /** Where Home or Wealth would send the address it is opened at. */
  function Picked() {
    return <output aria-label="Goes to">{useSelectedAccount() ?? 'nowhere'}</output>
  }
  const goesTo = (route: string) => {
    renderPlain(
      <Routes>
        <Route path="*" element={<Picked />} />
      </Routes>,
      route,
    )
    return screen.getAllByLabelText('Goes to').at(-1)!.textContent
  }

  it("goes to that account's own page, its id kept to its own part of the address", () => {
    expect(goesTo('/?select=acct-1')).toBe('/accounts/acct-1')
    expect(goesTo('/wealth?select=a%2Fb')).toBe('/accounts/a%2Fb')
  })

  it('leaves every other address where it is', () => {
    expect(goesTo('/')).toBe('nowhere')
    expect(goesTo('/wealth?select=')).toBe('nowhere')
  })
})
