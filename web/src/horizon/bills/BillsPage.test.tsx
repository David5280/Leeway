import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { CashFlow, Forecast } from '../../api/client'
import { DUES, FORECAST, ON_CARDS } from '../../test/billsAhead'
import { forecastOf } from '../../test/calendar'
import { failing, renderSignedIn } from '../../test/fake'
import { bill, cashFlow, planServer } from '../../test/planning'
import { BillsPage } from './BillsPage'

interface Served {
  forecast?: Forecast
  flow?: Partial<CashFlow>
}

async function openBills({ forecast = FORECAST, flow = {} }: Served = {}) {
  planServer({
    get_forecast: () => forecast,
    get_cash_flow: () => cashFlow({ nextPayday: '2026-11-20', ...flow }),
    list_bills: () => ({
      bills: [bill({ name: 'Rent', amountCents: 150_000, anchorDate: '2026-11-25' })],
      monthlyCents: 157_599,
      subscriptionsMonthlyCents: 1_599,
      ended: [],
      cardPayments: [],
    }),
  })
  renderSignedIn(<BillsPage />, { route: '/spending/bills' })
  await screen.findByRole('heading', { level: 1 })
}

const heading = () => screen.getByRole('heading', { level: 1 })
const why = () => document.querySelector('.hz-why')!
const readout = () => screen.getByRole('region', { name: 'Where things stand' })
const lookAtDay = (value: number) =>
  fireEvent.change(screen.getByRole('slider', { name: 'The day to look at' }), {
    target: { value },
  })
const paycheck = (name: string) => screen.getByRole('region', { name })

describe('the answer', () => {
  it('says what is due before payday, whether checking covers it, and the paycheck with most to pay', async () => {
    await openBills()
    expect(heading()).toHaveTextContent('$60 in bills before Fri, Nov 20')
    expect(why()).toHaveTextContent('Checking covers it. At its lowest it holds $1,440')
    expect(why()).toHaveTextContent(
      'Your Nov 20 paycheck has the most to pay: 60% of it leaves for bills.',
    )
  })

  it('says so when nothing is due', async () => {
    await openBills({ flow: { billsDue: [], billsDueCents: 0 } })
    expect(heading()).toHaveTextContent('Nothing is due before Fri, Nov 20')
    expect(why()).not.toHaveTextContent('Checking covers')
  })

  it('warns when checking runs out first, with what would cover it', async () => {
    await openBills({ flow: { cashCents: 1_000, safeCents: 0, shortfallCents: 5_000 } })
    expect(why()).not.toHaveTextContent('Checking covers')
    const [warning] = screen.getAllByRole('note', { name: 'Below zero before payday' })
    expect(warning).toHaveTextContent('Checking goes below $0')
  })

  it('passes on what the calendar left out', async () => {
    await openBills({ forecast: forecastOf(DUES, 'Some events were left out.', ON_CARDS) })
    expect(screen.getByText('Some events were left out.')).toBeInTheDocument()
  })
})

describe('moving along the days', () => {
  it('starts on today, with what bills come to', async () => {
    await openBills()
    expect(readout()).toHaveTextContent('Today, Tue, Nov 17')
    expect(readout()).toHaveTextContent('Due today$60')
    expect(await within(readout()).findByText('$18,912')).toBeInTheDocument()
    expect(readout()).toHaveTextContent('Phone is overdue: $60.00.')
  })

  it('names what a day takes, and what is due by then', async () => {
    await openBills()
    lookAtDay(8)
    expect(readout()).toHaveTextContent('Wed, Nov 25')
    expect(readout()).toHaveTextContent('That day$1,500By then$1,560')
    expect(readout()).toHaveTextContent('Rent takes $1,500.00.')
    lookAtDay(9)
    expect(readout()).toHaveTextContent('Streaming, $15.99, goes on Acme Card.')
    lookAtDay(23)
    expect(readout()).toHaveTextContent('Acme Card payment takes $40.00. Lisbon trip.')
  })

  it('names the next thing due on a day with nothing', async () => {
    await openBills()
    lookAtDay(10)
    expect(readout()).toHaveTextContent(
      'Nothing is due. Next is Acme Card payment, $40.00 on Dec 10.',
    )
    lookAtDay(30)
    expect(readout()).toHaveTextContent('Nothing more is due in the weeks shown.')
  })

  it('says what to put aside for an event', async () => {
    const trip = DUES.map((item) =>
      item.type === 'event' ? { ...item, suggestedCents: 40_000, basedOn: 2 } : item,
    )
    await openBills({ forecast: forecastOf(trip) })
    lookAtDay(23)
    expect(readout()).toHaveTextContent('Lisbon trip: put $400 aside.')
    expect(paycheck('Dec 4 paycheck')).toHaveTextContent('Dec 10. From 2 past trips$400')
  })
})

describe('which paycheck pays what', () => {
  it('lists each paycheck’s bills, each opening where it is changed', async () => {
    await openBills()
    const first = paycheck('Nov 20 paycheck')
    expect(first).toHaveTextContent(
      '60% of about $2,500 leaves for bills. $15.99 more goes on cards.',
    )
    expect(within(first).getByRole('link', { name: /Rent/ })).toHaveAttribute(
      'href',
      '/spending/bills?bill=rent',
    )
    expect(first).toHaveTextContent('Streaming Nov 26, on Acme Card$15.99')
    expect(paycheck('Before Nov 20')).toHaveTextContent('Phone Overdue$60.00')
    const last = paycheck('Dec 4 paycheck')
    expect(last).toHaveTextContent('Counted through Dec 28.')
    expect(within(last).getByRole('link', { name: /Acme Card payment/ })).toHaveAttribute(
      'href',
      '/accounts/card-a',
    )
    expect(within(last).getByRole('link', { name: /Lisbon trip/ })).toHaveAttribute(
      'href',
      '/plan/trips/2026-12-10/2026-12-14',
    )
  })

  it('says so of a paycheck with nothing due, and shows no list with nothing at all', async () => {
    const paydays = DUES.filter((item) => item.type === 'payday')
    await openBills({ forecast: forecastOf(paydays) })
    expect(paycheck('Nov 20 paycheck')).toHaveTextContent('Nothing is due from it.')
  })

  it('leaves the list out when nothing is due and no payday is known', async () => {
    await openBills({ forecast: forecastOf([]) })
    expect(screen.queryByRole('heading', { name: 'Which paycheck pays what' })).toBeNull()
  })

  it('has nothing to open for an event already paid for', async () => {
    const party = DUES.map((item) =>
      item.type === 'event'
        ? { ...item, kind: 'birthday' as const, tripPage: undefined, suggestedCents: 0 }
        : item,
    )
    await openBills({ forecast: forecastOf(party) })
    const last = paycheck('Dec 4 paycheck')
    expect(last).toHaveTextContent('Nothing left to set aside')
    expect(within(last).queryByRole('link', { name: /Lisbon/ })).toBeNull()
  })

  it('shows a paycheck that does not cover its bills', async () => {
    const small = DUES.map((item) =>
      item.type === 'payday' ? { ...item, amountCents: 100_000 } : item,
    )
    await openBills({ forecast: forecastOf(small) })
    expect(paycheck('Nov 20 paycheck')).toHaveTextContent('150% of about $1,000 leaves for bills.')
  })
})

describe('the bills themselves', () => {
  it('are added and changed under the picture', async () => {
    await openBills()
    await userEvent.click(await screen.findByRole('button', { name: 'Add a bill' }))
    expect(await screen.findByRole('region', { name: 'New bill' })).toBeVisible()
  })

  it('stay there when the weeks ahead cannot be read', async () => {
    planServer({ get_forecast: failing('no calendar') })
    renderSignedIn(<BillsPage />, { route: '/spending/bills' })
    expect(await screen.findByText(/couldn’t read your bills just now/)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Add a bill' })).toBeVisible()
  })
})
