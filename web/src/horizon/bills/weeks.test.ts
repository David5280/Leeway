import { describe, expect, it } from 'vitest'
import type { ForecastItem } from '../../api/client'
import { forecastOf } from '../../test/calendar'
import { DUES, FORECAST, ON_CARDS } from '../../test/billsAhead'
import { dueIn, heaviest, standingOn, weeksOf } from './weeks'

const weeks = weeksOf(FORECAST)

describe('dueIn', () => {
  it('lists what leaves checking, what rides on a card and events, soonest first', () => {
    expect(dueIn(FORECAST).map(({ kind, name, day, cents }) => [kind, name, day, cents])).toEqual([
      ['bill', 'Phone', 0, 6_000],
      ['bill', 'Rent', 8, 150_000],
      ['on_card', 'Streaming', 9, 1_599],
      ['payment', 'Acme Card payment', 23, 4_000],
      ['event', 'Lisbon trip', 23, null],
    ])
  })

  it('counts something overdue today, and says it is overdue', () => {
    expect(dueIn(FORECAST)[0]).toMatchObject({ date: '2026-11-17', overdue: true })
  })
})

describe('weeksOf', () => {
  it('gives each paycheck what is due before the next, and the part of it that leaves', () => {
    expect(
      weeks.paychecks.map(
        ({ payday, startDay, endDay, leavesCents, onCardsCents, share, whole }) => ({
          payday,
          days: [startDay, endDay],
          leavesCents,
          onCardsCents,
          share,
          whole,
        }),
      ),
    ).toEqual([
      {
        payday: null,
        days: [0, 3],
        leavesCents: 6_000,
        onCardsCents: 0,
        share: null,
        whole: true,
      },
      {
        payday: '2026-11-20',
        days: [3, 17],
        leavesCents: 150_000,
        onCardsCents: 1_599,
        share: 0.6,
        whole: true,
      },
      // The weeks end before its next payday, so more may be due from it.
      {
        payday: '2026-12-04',
        days: [17, 42],
        leavesCents: 4_000,
        onCardsCents: 0,
        share: 0.016,
        whole: false,
      },
    ])
  })

  it('is one stretch of days with no payday in sight', () => {
    const noPay = DUES.filter((item) => item.type !== 'payday')
    const { paychecks, days } = weeksOf(forecastOf(noPay, null, ON_CARDS))
    expect(days).toBe(42)
    expect(paychecks).toHaveLength(1)
    expect(paychecks[0]).toMatchObject({ payday: null, share: null, leavesCents: 160_000 })
  })
})

describe('heaviest', () => {
  it('names the paycheck that gives up most, of those seen whole', () => {
    expect(heaviest(weeks)).toMatchObject({ payday: '2026-11-20', share: 0.6 })
  })

  it('names none while pay is not known', () => {
    const unknown = DUES.map((item): ForecastItem =>
      item.type === 'payday' ? { ...item, amountCents: null } : item,
    )
    expect(heaviest(weeksOf(forecastOf(unknown)))).toBeNull()
  })
})

describe('standingOn', () => {
  it('adds up what leaves checking that day and by then, and names what is next', () => {
    expect(standingOn(weeks, 8)).toMatchObject({
      date: '2026-11-25',
      dayCents: 150_000,
      soFarCents: 156_000,
      next: { name: 'Acme Card payment' },
    })
  })

  it('counts nothing for a bill on a card or an event, which leave checking later', () => {
    expect(standingOn(weeks, 9)).toMatchObject({ dayCents: 0, soFarCents: 156_000 })
    expect(standingOn(weeks, 9).due.map((one) => one.name)).toEqual(['Streaming'])
    expect(standingOn(weeks, 40).next).toBeNull()
  })
})
