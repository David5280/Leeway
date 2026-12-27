import { describe, expect, it } from 'vitest'
import { exampleHorizon } from '../test/horizon'
import { forecastOn } from '../test/forecast'
import { lookBack, monthsLater, movedBy, pathOf } from './lookBack'

const horizon = exampleHorizon() // On Mar 10, 2026.
const on = (day: string) => forecastOn(day, horizon)
const days = (weeks: ReturnType<typeof on>[]) => weeks.map(({ day }) => day)

describe('lookBack', () => {
  it('takes the latest that is four weeks old', () => {
    const weeks = ['2026-01-27', '2026-02-03', '2026-02-10', '2026-02-17', '2026-03-10'].map(on)
    expect(lookBack(weeks, horizon.today)?.day).toBe('2026-02-10')
  })

  it('takes the oldest while none is, from a week on', () => {
    expect(lookBack([on('2026-02-24'), on('2026-03-03')], horizon.today)?.day).toBe('2026-02-24')
    expect(lookBack([on('2026-03-03')], horizon.today)?.day).toBe('2026-03-03')
    expect(lookBack([on('2026-03-04')], horizon.today)).toBeNull()
    expect(lookBack([], horizon.today)).toBeNull()
  })
})

describe('pathOf', () => {
  it('ends on what is expected now, never what was kept earlier today', () => {
    const kept = { ...on(horizon.today), owedCents: 1 }
    const path = pathOf([on('2026-03-03'), kept], horizon)
    expect(days(path)).toEqual(['2026-03-03', horizon.today])
    expect(path.at(-1)!.owedCents).toBe(on(horizon.today).owedCents)
  })

  it('holds only the past with nothing to plan from now', () => {
    expect(days(pathOf([on('2026-03-03')], { ...horizon, ahead: null }))).toEqual(['2026-03-03'])
  })
})

describe('movedBy', () => {
  const was = forecastOn('2026-02-10', horizon, {
    plan: { cards: '2026-11-01', trip: null },
    usual: { cards: '2028-01-01' },
  })
  const now = { ...was, plan: { cards: '2027-01-01', trip: '2027-01-01' }, usual: null }

  it('counts whole months between two dates, over a year', () => {
    expect(monthsLater('2026-11-01', '2027-01-01')).toBe(2)
    expect(monthsLater('2027-01-01', '2026-11-01')).toBe(-2)
    expect(movedBy(was, now, 'plan', 'cards')).toBe(2)
  })

  it('cannot tell with no date then or now, or an entry that is new', () => {
    expect(movedBy(was, now, 'plan', 'trip')).toBeNull()
    expect(movedBy(was, now, 'usual', 'cards')).toBeNull()
    expect(movedBy(was, now, 'plan', 'boat')).toBeNull()
  })
})
