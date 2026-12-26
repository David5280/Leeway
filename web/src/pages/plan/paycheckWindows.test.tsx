// Which paycheck pays what: the weeks ahead cut at each payday, each bill
// falling to the paycheck before it, from checking or on a card. The grouping
// (paycheckWindows.ts) is tested alone, then the card on Bills and ahead.

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ForecastItem } from '../../api/client'
import { forecastOf } from '../../test/calendar'
import { paydayWindows } from '../../lib/paydayWindows'
import { planServer, renderPlanning } from '../../test/planning'
import { dueItems, paycheckWindows } from './paycheckWindows'
import { dotRadius } from './PaycheckBills'

const PAYDAYS: ForecastItem[] = [
  { type: 'payday', date: '2026-11-20', amountCents: 250_000 },
  { type: 'payday', date: '2026-12-04', amountCents: 250_000 },
]

const ITEMS: ForecastItem[] = [
  ...PAYDAYS,
  // Overdue: still to pay, so it counts from today.
  { type: 'bill', date: '2026-11-15', billId: 'b0', name: 'Phone', amountCents: 6_000 },
  { type: 'bill', date: '2026-11-25', billId: 'b1', name: 'Rent', amountCents: 150_000 },
  {
    type: 'bill',
    date: '2026-12-10',
    billId: null,
    accountId: 'card-a',
    name: 'Acme Card payment',
    amountCents: 4_000,
  },
]

const ON_CARDS = [
  {
    date: '2026-11-26',
    billId: 'b2',
    name: 'Streaming',
    amountCents: 1_599,
    cardId: 'card-a',
    cardName: 'Acme Card',
  },
]

const FORECAST = forecastOf(ITEMS, null, ON_CARDS)

describe('dueItems', () => {
  it('lists bills from checking and on cards together, an overdue one from today', () => {
    expect(dueItems(FORECAST).map((item) => [item.date, item.name, item.cardName])).toEqual([
      ['2026-11-17', 'Phone', null],
      ['2026-11-25', 'Rent', null],
      ['2026-11-26', 'Streaming', 'Acme Card'],
      ['2026-12-10', 'Acme Card payment', null],
    ])
  })
})

describe('paycheckWindows', () => {
  it('gives each paycheck the bills due before the next payday', () => {
    const windows = paycheckWindows(FORECAST)
    expect(windows.map((one) => [one.payday, one.start, one.end])).toEqual([
      [null, '2026-11-17', '2026-11-19'],
      ['2026-11-20', '2026-11-20', '2026-12-03'],
      ['2026-12-04', '2026-12-04', '2026-12-28'],
    ])
    expect(windows[1]).toMatchObject({ fromCheckingCents: 150_000, onCardsCents: 1_599 })
    expect(windows[2]).toMatchObject({ fromCheckingCents: 4_000, onCardsCents: 0 })
  })

  it('leaves out the days before the first payday when nothing is due in them', () => {
    const quiet = forecastOf(PAYDAYS)
    expect(paycheckWindows(quiet).map((one) => one.payday)).toEqual(['2026-11-20', '2026-12-04'])
  })

  it('starts with the first paycheck when payday is today', () => {
    const forecast = forecastOf([
      { type: 'payday', date: '2026-11-17', amountCents: 250_000 },
      { type: 'bill', date: '2026-11-18', billId: 'b1', name: 'Rent', amountCents: 150_000 },
    ])
    const windows = paycheckWindows(forecast)
    expect(windows).toHaveLength(1)
    expect(windows[0]).toMatchObject({ payday: '2026-11-17', fromCheckingCents: 150_000 })
  })

  it('ends at today with no weeks to read', () => {
    const empty = { today: '2026-11-17', weeks: [], onCards: [] }
    expect(paycheckWindows(empty)).toEqual([])
  })
})

describe('paydayWindows', () => {
  it('knows the last paycheck may have more due than the weeks show', () => {
    expect(paydayWindows(FORECAST).map((one) => [one.payday?.date, one.whole])).toEqual([
      [undefined, true],
      ['2026-11-20', true],
      ['2026-12-04', false],
    ])
  })

  it('has none before pay is set up', () => {
    expect(paydayWindows(forecastOf([]))).toEqual([])
  })
})

describe('dotRadius', () => {
  it('grows with the square root of the amount, and stops at a size that fits', () => {
    expect(dotRadius(0)).toBe(3)
    expect(dotRadius(10_000)).toBeCloseTo(3 + 10 / 2.2)
    expect(dotRadius(10_000_000)).toBe(16)
  })
})

describe('Which paycheck pays what', () => {
  it('draws the weeks ahead and says what each paycheck covers', async () => {
    planServer({ get_forecast: () => FORECAST })
    renderPlanning('/spending/bills')
    const card = await screen.findByRole('region', { name: 'Which paycheck pays what' })
    const drawn = card.querySelector('.paycheck-bills-line')!
    expect(drawn).toHaveAttribute('aria-hidden', 'true')
    // Four dues, one on a card; two paydays.
    expect(drawn.querySelectorAll('.pb-dot')).toHaveLength(4)
    expect(drawn.querySelectorAll('.pb-dot-card')).toHaveLength(1)
    expect(drawn.querySelectorAll('.pb-payday')).toHaveLength(2)
    const rows = within(card)
      .getAllByText(/paycheck$|^Before/, { selector: '.playbook-row-name' })
      .map((name) => name.closest('.pb-row')!.textContent)
    expect(rows).toEqual([
      'Before Nov 20Phone $60.00$60.00',
      'Nov 20 paycheckRent $1,500.00 · Acme Card: Streaming $15.99$1,500.00+ $15.99 on cards',
      // The weeks end before the next payday, and it says so.
      'Dec 4 paycheckAcme Card payment $40.00 (through Dec 28 only)$40.00',
    ])
  })

  it('says a paycheck with nothing due has no bills', async () => {
    planServer({ get_forecast: () => forecastOf(PAYDAYS) })
    renderPlanning('/spending/bills')
    const card = await screen.findByRole('region', { name: 'Which paycheck pays what' })
    expect(within(card).getAllByText(/^No bills due/)).toHaveLength(2)
  })

  it('stays away without a payday ahead', async () => {
    planServer({})
    renderPlanning('/spending/bills')
    await screen.findByRole('heading', { name: 'Bills and ahead' })
    expect(screen.queryByRole('region', { name: 'Which paycheck pays what' })).toBeNull()
  })
})
