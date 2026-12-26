// What Bills and ahead and Your plan hold: the sections the old Plan screen
// had, each shown once. Your plan's own order is in
// plan/payday/paydayTab.test.tsx, and Wealth's in wealthTab.test.tsx.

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
    ended: [],
    cardPayments: [],
  }),
  list_categories: () => [],
  find_recurring: () => [],
}

describe('Bills and ahead', () => {
  it('holds the cash until payday and the bills, as a section of Spending', async () => {
    const server = planServer(quietBills)
    renderPlanning(paths.bills())
    expect(screen.getByRole('heading', { level: 1, name: 'Bills and ahead' })).toBeInTheDocument()
    const sections = within(screen.getByRole('navigation', { name: 'Spending sections' }))
    expect(
      sections.getByRole('link', { name: 'Bills and ahead', current: 'page' }),
    ).toBeInTheDocument()
    expect(sections.getByRole('link', { name: 'This month' })).toHaveAttribute('href', '/spending')
    expect(await screen.findByRole('region', { name: 'Until payday' })).toBeVisible()
    expect(await screen.findByRole('region', { name: 'Bills' })).toBeVisible()
    // Cash that could earn more is shown once, under Wealth.
    expect(server.actions('get_idle_cash')).toHaveLength(0)
  })
})

describe('Your plan', () => {
  it('heads the paycheck and goals with its own name, once, and leaves the cash to Bills', async () => {
    planServer({ list_goals: () => [], list_accounts: () => [] })
    renderPlanning(paths.plan())
    expect(await screen.findByRole('heading', { level: 1, name: 'Your plan' })).toBeVisible()
    expect(screen.getAllByRole('heading', { name: 'Your plan' })).toHaveLength(1)
    expect(screen.queryByRole('region', { name: 'Until payday' })).toBeNull()
  })
})
