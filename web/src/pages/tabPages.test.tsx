// What Bills and Plan hold: the sections the old Plan screen had, each shown
// once. Plan's own order is in plan/payday/paydayTab.test.tsx, and Wealth's
// in wealthTab.test.tsx.

import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { planServer, renderPlanning } from '../test/planning'
import { paths } from '../routes'

afterEach(() => vi.unstubAllGlobals())

const quietBills = {
  list_bills: () => ({
    bills: [],
    monthlyCents: 0,
    subscriptionsMonthlyCents: 0,
    cardPayments: [],
  }),
  list_categories: () => [],
  find_recurring: () => [],
}

describe('Bills', () => {
  it('lists the bills as a section of Spending, without the cash until payday', async () => {
    const server = planServer(quietBills)
    renderPlanning(paths.bills())
    expect(
      screen.getByRole('heading', { level: 1, name: 'Bills and subscriptions' }),
    ).toBeInTheDocument()
    const sections = within(screen.getByRole('navigation', { name: 'Spending sections' }))
    expect(sections.getByRole('link', { name: 'Bills', current: 'page' })).toBeInTheDocument()
    expect(sections.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/spending')
    expect(await screen.findByRole('region', { name: 'Bills' })).toBeVisible()
    // Each is shown once, on Payday or under Wealth.
    expect(screen.queryByRole('region', { name: 'Until payday' })).toBeNull()
    expect(server.actions('get_idle_cash')).toHaveLength(0)
  })
})

describe('Plan', () => {
  it('heads the paycheck and goals with the tab’s own name, once', async () => {
    planServer({ list_goals: () => [], list_accounts: () => [] })
    renderPlanning(paths.plan())
    expect(await screen.findByRole('heading', { level: 1, name: 'Plan' })).toBeVisible()
    expect(screen.getAllByRole('heading', { name: 'Plan' })).toHaveLength(1)
  })
})
