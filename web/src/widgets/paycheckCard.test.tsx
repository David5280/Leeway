// Home's Paycheck by paycheck card (ComingUp.tsx): the days before payday,
// then each paycheck with its bar, what it leaves and its bills by name, and
// the line naming the tightest one, then the next two weeks by day
// (DueSoon.tsx). It opens Bills and ahead, where the six weeks are listed.

import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ForecastItem } from '../api/client'
import { forecastOf } from '../test/calendar'
import { failing, fakeServer, renderSignedIn, settingsHandlers } from '../test/fake'
import { ComingUpWidget } from './ComingUp'

const NAME = 'Paycheck by paycheck'

const payday = (date: string, amountCents: number | null = 200000): ForecastItem => ({
  type: 'payday',
  date,
  amountCents,
})
const bill = (name: string, date: string, amountCents: number, overdue = false): ForecastItem => ({
  type: 'bill',
  date,
  billId: `bill-${name}`,
  name,
  amountCents,
  ...(overdue && { overdue: true as const }),
})
/** A card's payment on Nov 19: $35 still owed toward its minimum, and its statement when given. */
const visa = (statementCents?: number, name = 'Visa payment'): ForecastItem => ({
  type: 'bill',
  date: '2026-11-19',
  billId: null,
  accountId: 'card-1',
  name,
  amountCents: 3500,
  ...(statementCents !== undefined && { statementCents }),
})
const birthday: ForecastItem = {
  type: 'event',
  id: 'sam 2026-12-01',
  date: '2026-12-01',
  endsOn: '2026-12-01',
  title: "Sam's birthday",
  kind: 'birthday',
  suggestedCents: 6000,
  basedOn: 2,
}

/** Today is Nov 17: an overdue gym bill, then three paydays two weeks apart. */
const AHEAD = [
  bill('Gym', '2026-11-12', 4000, true),
  payday('2026-11-20'),
  bill('Rent', '2026-11-25', 150000),
  bill('Phone', '2026-11-28', 6000),
  birthday,
  payday('2026-12-04'),
  bill('Car', '2026-12-10', 42500),
  payday('2026-12-18'),
  bill('Netflix', '2026-12-20', 1500),
]

function show(items: ForecastItem[]) {
  fakeServer({ get_forecast: () => forecastOf(items) })
  renderSignedIn(<ComingUpWidget />)
}

/** The card once loaded: then its one link, to Bills and ahead, is there. */
const loaded = () =>
  waitFor(() => {
    const card = screen.getByRole('region', { name: NAME })
    within(card).getByRole('link')
    return card
  })

const rows = (card: HTMLElement) =>
  [...card.querySelectorAll('.paycheck-row')].map((row) => row.textContent)

const dueRows = (card: HTMLElement) =>
  [...card.querySelectorAll('.due-soon-row')].map((row) => row.textContent)

describe('Paycheck by paycheck', () => {
  it('splits the weeks at each payday, names the tightest and opens Bills and ahead', async () => {
    show(AHEAD)
    const card = await loaded()
    expect(card).toHaveTextContent(
      'Your tightest paycheck is Nov 20, with $380 left after what is due.',
    )
    // The last paycheck runs past the six weeks, so its bills are not all known: it is left out.
    expect(rows(card)).toEqual([
      'Now$40.00due$40.00 due: GymNo payment found for Gym',
      'Nov 20$380left$2,000 in, $1,620.00 due: Rent, Phone and events ahead',
      'Dec 4$1,575left$2,000 in, $425.00 due: Car',
    ])
    expect(within(card).getByRole('link')).toHaveAttribute('href', '/spending/bills')
  })

  it('draws each bar to one scale, what is due and what is left', async () => {
    show(AHEAD)
    const card = await loaded()
    const widths = [...card.querySelectorAll('.paycheck-bar')].map((bar) =>
      [...bar.children].map((part) => [
        part.className.replace('paycheck-part paycheck-', ''),
        (part as HTMLElement).style.getPropertyValue('--w'),
      ]),
    )
    expect(widths).toEqual([
      [['bills', '2%']],
      [
        ['bills', '78%'],
        ['aside', '3%'],
        ['left', '19%'],
      ],
      [
        ['bills', '21.25%'],
        ['left', '78.75%'],
      ],
    ])
  })

  it('marks a paycheck that falls short in red, as the tightest', async () => {
    show([payday('2026-11-20'), bill('Rent', '2026-11-25', 250000), payday('2026-12-04')])
    const card = await loaded()
    expect(card).toHaveTextContent(
      'The Nov 20 paycheck falls $500 short of what is due before the next.',
    )
    expect(rows(card)).toEqual(['Nov 20$500short$2,000 in, $2,500.00 due: Rent'])
    expect(card.querySelector('.money-problem')).toHaveTextContent('$500')
    expect(card.querySelector('.paycheck-short')).not.toBeNull()
  })

  it('counts the bills past two and says when a paycheck has none', async () => {
    show([
      payday('2026-11-20'),
      bill('A', '2026-11-21', 1000),
      bill('B', '2026-11-22', 1000),
      bill('C', '2026-11-23', 1000),
      bill('D', '2026-11-24', 1000),
      payday('2026-12-04'),
      payday('2026-12-18'),
    ])
    const card = await loaded()
    expect(rows(card)).toEqual([
      'Nov 20$1,960left$2,000 in, $40.00 due: A, B and 2 more',
      'Dec 4$2,000left$2,000 in, nothing due',
    ])
  })

  it('shows what is due while the paycheck amount is unknown', async () => {
    show([
      payday('2026-11-20', null),
      bill('Rent', '2026-11-25', 150000),
      payday('2026-12-04', null),
    ])
    const card = await loaded()
    expect(card).toHaveTextContent(
      '$1,500.00 is due across the paychecks ahead. Confirm your pay to see what each one leaves.',
    )
    expect(rows(card)).toEqual(['Nov 20$1,500.00due$1,500.00 due: Rent'])
  })

  it('says when the next paycheck comes while the one after is past six weeks', async () => {
    show([bill('Rent', '2026-11-25', 150000), payday('2026-12-20')])
    const card = await loaded()
    expect(card).toHaveTextContent(
      'Your next paycheck is Dec 20. The one after it falls past six weeks, so what it leaves shows closer to then.',
    )
    expect(rows(card)).toEqual(['Now$1,500.00due$1,500.00 due: Rent'])
  })

  it('lists the next two weeks by day, leaving the overdue to the rows above', async () => {
    show(AHEAD)
    const card = await loaded()
    expect(dueRows(card)).toEqual(['Nov 25Rent$1,500.00', 'Nov 28Phone$60.00'])
    expect(card.querySelector('.due-soon')).toHaveTextContent(/^Next two weeks/)
  })

  it("leads a card's payment with its statement, its minimum under the name", async () => {
    show([visa(64250), payday('2026-11-20')])
    expect(dueRows(await loaded())).toEqual([
      'Nov 19Visa payment$642.50Costs no interest, or $35.00 minimum',
    ])
  })

  it('shows only the minimum when no statement is known, or it is no more', async () => {
    show([visa(), visa(3500, 'Store card payment'), payday('2026-11-20')])
    expect(dueRows(await loaded())).toEqual([
      'Nov 19Visa payment$35.00',
      'Nov 19Store card payment$35.00',
    ])
  })

  it('counts what is past five, and says when nothing is due', async () => {
    const six = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => bill(name, '2026-11-21', 1000))
    show([payday('2026-11-20'), ...six])
    const card = await loaded()
    expect(dueRows(card)).toHaveLength(5)
    expect(card).toHaveTextContent('1 more in the weeks ahead')
  })

  it('says when nothing is due in the next two weeks', async () => {
    show([payday('2026-11-20'), bill('Car', '2026-12-10', 42500)])
    expect(await loaded()).toHaveTextContent('Next two weeksNothing due from checking')
  })

  it('offers to set up pay, in one calm line, before any payday is known', async () => {
    show([bill('Rent', '2026-11-25', 150000)])
    const line = await screen.findByRole('link', {
      name: 'Set up your pay to see each paycheck ahead',
    })
    expect(line).toHaveAttribute('href', '/plan')
    expect(screen.queryByRole('region', { name: NAME })).not.toBeInTheDocument()
  })

  it('says why the weeks ahead could not be read', async () => {
    fakeServer(
      { ...settingsHandlers() },
      { '/api/actions/get_forecast': failing('Database is down') },
    )
    renderSignedIn(<ComingUpWidget />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
    expect(within(screen.getByRole('region', { name: NAME })).queryByRole('link')).toBeNull()
  })
})
