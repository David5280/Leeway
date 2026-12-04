// The Plan tab in the map's order: this paycheck (or on payday the close-out
// first), cash until payday, the goals it feeds, then the pages a tap deeper.
// Bills live under Spending, so none is listed here. And those pages: Your
// pay and the six weeks ahead, each reachable from Plan with a way back.

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
    cardPayments: [],
  }),
  list_categories: () => [],
  find_recurring: () => [],
}

/** Plan's regions, top to bottom: the paycheck and cash, then its goals, then a tap deeper. */
const PLAN_REGIONS = [
  'This paycheck',
  'Until payday',
  'Set aside',
  'Can I afford it?',
  'Yearly costs',
  'More on your pay and cards',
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
  it('reads top to bottom as the map says: paycheck, cash, a tap deeper, then the goals', async () => {
    planServer({
      ...quietBills,
      list_goals: () => [],
      list_accounts: () => [],
      get_forecast: () => forecastOf(SOON),
    })
    renderPlanning(paths.plan())
    await screen.findByRole('region', { name: 'This paycheck' })
    await screen.findByRole('region', { name: 'Until payday' })
    await screen.findByRole('region', { name: 'Yearly costs' })
    await screen.findByRole('region', { name: 'Your goals' })
    expect(regionNames()).toEqual(PLAN_REGIONS)
    const more = within(screen.getByRole('region', { name: 'More on your pay and cards' }))
    expect(more.getByRole('link', { name: /Your pay/ })).toHaveAttribute('href', '/plan/pay')
    expect(more.getByRole('link', { name: /Paying off your cards/ })).toHaveAttribute(
      'href',
      '/plan/cards',
    )
    // The paychecks after this one are on Home now, so Plan keeps to this one.
    expect(screen.queryByRole('link', { name: /Six weeks ahead/ })).toBeNull()
    // Pay lives a tap deeper, in one place.
    expect(screen.queryByRole('region', { name: 'Your pay' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'This week' })).toBeNull()
  })

  it('lists no bill and leads to none: bills live under Spending', async () => {
    planServer({ ...quietBills, get_forecast: () => forecastOf(SOON) })
    renderPlanning(paths.plan())
    await screen.findByRole('region', { name: 'Until payday' })
    expect(screen.queryByRole('region', { name: 'Next two weeks' })).toBeNull()
    expect(screen.queryByText('Rent')).toBeNull()
    expect(screen.queryByRole('link', { name: /Bills and subscriptions/ })).toBeNull()
  })

  it('opens with how the last period closed on payday, then this paycheck', async () => {
    planServer({ ...quietBills, get_payday_playbook: () => playbookOf({ justPaid: true }) })
    renderPlanning(paths.plan())
    await screen.findByRole('region', { name: 'Last paycheck' })
    await screen.findByRole('region', { name: 'Until payday' })
    expect(regionNames().slice(0, 3)).toEqual(['Last paycheck', 'This paycheck', 'Until payday'])
  })
})

describe('Your pay', () => {
  it('opens from Plan with the pay, its choices and the paystub, and leads back', async () => {
    planServer({ ...quietBills, get_pay: () => payView() })
    renderPlanning(paths.plan())
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: /Your pay/ }))
    expect(screen.getByRole('heading', { level: 1, name: 'Your pay' })).toBeVisible()
    expect(await screen.findByRole('region', { name: 'Your pay' })).toHaveTextContent(
      'Each paycheck$2,100',
    )
    expect(screen.getByRole('button', { name: 'Looks right' })).toBeVisible()
    // Importing or redoing a paystub stays in Settings, and the card leads there.
    const paystub = await screen.findByRole('region', { name: 'Your paystub' })
    expect(await within(paystub).findByText(/No paystub yet/)).toBeVisible()
    expect(within(paystub).getByRole('link')).toHaveAttribute('href', '/settings/paystub')
    await user.click(screen.getByRole('link', { name: 'Plan', current: false }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Plan' })).toBeVisible()
  })
})

describe('Six weeks ahead', () => {
  it('lists the weeks and leads back to Home, where its card is', async () => {
    planServer({ ...quietBills, get_forecast: () => forecastOf(SOON) })
    renderPlanning(paths.sixWeeks())
    expect(screen.getByRole('heading', { level: 1, name: 'Six weeks ahead' })).toBeVisible()
    expect(await screen.findByRole('region', { name: 'Week of Dec 1' })).toHaveTextContent(
      'Comedy show',
    )
    expect(document.querySelector('.back-link')).toHaveAttribute('href', '/')
  })
})
