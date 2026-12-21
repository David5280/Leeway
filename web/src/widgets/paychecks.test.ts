// The six weeks as stretches between paydays (paychecks.ts): the edges the
// card's own tests (paycheckCard.test.tsx) do not reach.

import { describe, expect, it } from 'vitest'
import type { ForecastItem } from '../api/client'
import { forecastOf } from '../test/calendar'
import { barScale, paycheckStretches, tightest } from './paychecks'

const event = (date: string, suggestedCents: number | null): ForecastItem => ({
  type: 'event',
  id: `show ${date}`,
  date,
  endsOn: date,
  title: 'Comedy show',
  kind: 'show',
  suggestedCents,
  basedOn: suggestedCents === null ? 0 : 1,
})
const payday = (date: string): ForecastItem => ({ type: 'payday', date, amountCents: 100000 })

describe('paycheckStretches', () => {
  it('shows the days before payday for money to set aside alone', () => {
    const [before] = paycheckStretches(
      forecastOf([event('2026-11-18', 5000), payday('2026-11-20'), payday('2026-12-04')]),
    )
    expect(before).toMatchObject({ payday: null, end: '2026-11-19', setAsideCents: 5000 })
  })

  it('sets nothing aside for an event with no past ones to go by', () => {
    const stretches = paycheckStretches(
      forecastOf([
        event('2026-11-18', null),
        payday('2026-11-20'),
        event('2026-11-22', null),
        payday('2026-12-04'),
      ]),
    )
    expect(stretches.map((one) => [one.payday, one.leftCents])).toEqual([['2026-11-20', 100000]])
  })

  it('counts an overdue bill against the paycheck that lands today', () => {
    const [today] = paycheckStretches(
      forecastOf([
        { type: 'bill', date: '2026-11-15', billId: 'b0', name: 'Phone', amountCents: 6000 },
        payday('2026-11-17'),
        payday('2026-12-01'),
      ]),
    )
    expect(today).toMatchObject({ payday: '2026-11-17', billsCents: 6000, leftCents: 94000 })
  })

  it('has no stretch while pay is not set up, or only one payday falls in the weeks', () => {
    expect(paycheckStretches(forecastOf([event('2026-11-18', 5000)]))).toEqual([])
    expect(paycheckStretches(forecastOf([payday('2026-11-20')]))).toEqual([])
  })
})

describe('tightest and barScale', () => {
  it('finds the tightest paycheck wherever it falls', () => {
    const rent: ForecastItem = {
      type: 'bill',
      date: '2026-12-10',
      billId: 'rent',
      name: 'Rent',
      amountCents: 90000,
    }
    const stretches = paycheckStretches(
      forecastOf([payday('2026-11-20'), payday('2026-12-04'), rent, payday('2026-12-18')]),
    )
    expect(tightest(stretches)?.payday).toBe('2026-12-04')
  })

  it('finds no tightest paycheck and still a scale of at least a cent with nothing known', () => {
    expect(tightest([])).toBeNull()
    expect(barScale([])).toBe(1)
  })
})
