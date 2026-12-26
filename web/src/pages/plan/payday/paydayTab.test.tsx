// Your plan in the map's order: this paycheck (or on payday the close-out
// first), your pay and paystub, then what to set aside and the goals it
// feeds, under its two sections. Bills and cash until payday live under
// Spending's Bills and ahead, so none is listed here.

import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ForecastItem } from '../../../api/client'
import { paths } from '../../../routes'
import { forecastOf } from '../../../test/calendar'
import { payView } from '../../../test/pay'
import { planServer, renderPlanning } from '../../../test/planning'
import { playbookOf } from '../../../test/playbook'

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

/** Your plan's regions, top to bottom: the paycheck and the pay behind it, then its goals. */
const PLAN_REGIONS = [
  'This paycheck',
  'Your pay',
  'Your paystub',
  'Set aside',
  'Can I afford it?',
  'Yearly costs',
  // Last, as the goals run across the page under the columns on a wide screen.
  'Emergency fund',
  'Your goals',
  // The empty goals card, inside Your goals.
  'No goals',
]

/** The region names on the page, top to bottom. */
const regionNames = () => screen.getAllByRole('region').map((one) => one.getAttribute('aria-label'))

/** Paydays, a bill and a trip inside the next two weeks, and a show just after them. */
const SOON: ForecastItem[] = [
  { type: 'payday', date: '2026-11-20', amountCents: 250_000 },
  { type: 'bill', date: '2026-11-25', billId: 'b1', name: 'Rent', amountCents: 150_000 },
  {
    type: 'event',
    id: 'cabin 2026-11-27',
    date: '2026-11-27',
    endsOn: '2026-11-29',
    title: 'Cabin weekend',
    kind: 'trip',
    suggestedCents: 40_000,
    basedOn: 2,
    tripPage: true,
  },
  { type: 'payday', date: '2026-11-30', amountCents: 250_000 },
  {
    type: 'event',
    id: 'show 2026-12-01',
    date: '2026-12-01',
    endsOn: '2026-12-01',
    title: 'Comedy show',
    kind: 'show',
    suggestedCents: null,
    basedOn: 0,
  },
]

describe('Plan', () => {
  it('reads top to bottom as the map says: paycheck, pay, then the goals, under its sections', async () => {
    planServer({
      ...quietBills,
      list_goals: () => [],
      list_accounts: () => [],
      get_forecast: () => forecastOf(SOON),
    })
    renderPlanning(paths.plan())
    await screen.findByRole('region', { name: 'This paycheck' })
    await screen.findByRole('region', { name: 'Your pay' })
    await screen.findByRole('region', { name: 'Yearly costs' })
    await screen.findByRole('region', { name: 'Your goals' })
    expect(regionNames()).toEqual(PLAN_REGIONS)
    // Debts is the section beside Your plan; cash until payday and the weeks ahead are Bills and ahead's.
    const sections = within(screen.getByRole('navigation', { name: 'Plan sections' }))
    expect(sections.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      paths.plan(),
      paths.cardPayoff(),
    ])
    expect(sections.getByRole('link', { name: 'Your plan', current: 'page' })).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Until payday' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'This week' })).toBeNull()
  })

  it('lists no bill and leads to none: bills live under Spending', async () => {
    planServer({ ...quietBills, get_forecast: () => forecastOf(SOON) })
    renderPlanning(paths.plan())
    await screen.findByRole('region', { name: 'Your pay' })
    expect(screen.queryByRole('region', { name: 'Next two weeks' })).toBeNull()
    expect(screen.queryByText('Rent')).toBeNull()
    expect(screen.queryByRole('link', { name: /Bills and subscriptions/ })).toBeNull()
  })

  it('opens with how the last period closed on payday, then this paycheck', async () => {
    planServer({ ...quietBills, get_payday_playbook: () => playbookOf({ justPaid: true }) })
    renderPlanning(paths.plan())
    await screen.findByRole('region', { name: 'Last paycheck' })
    await screen.findByRole('region', { name: 'Your pay' })
    expect(regionNames().slice(0, 3)).toEqual(['Last paycheck', 'This paycheck', 'Your pay'])
  })
})

describe('Your pay', () => {
  it('shows on Your plan with its choices and the paystub', async () => {
    planServer({ ...quietBills, get_pay: () => payView() })
    renderPlanning(paths.plan())
    expect(await screen.findByRole('region', { name: 'Your pay' })).toHaveTextContent(
      'Each paycheck$2,100',
    )
    expect(screen.getByRole('button', { name: 'Looks right' })).toBeVisible()
    // Importing or redoing a paystub stays in Settings, and the card leads there.
    const paystub = await screen.findByRole('region', { name: 'Your paystub' })
    expect(await within(paystub).findByText(/^Import one to see your yearly pay/)).toBeVisible()
    expect(within(paystub).getByRole('link')).toHaveAttribute('href', '/settings/paystub')
  })
})
