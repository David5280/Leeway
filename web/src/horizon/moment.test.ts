import { describe, expect, it } from 'vitest'
import { exampleHorizon } from '../test/horizon'
import { dayStanding, firstShort, monthStanding } from './moment'
import { AS_PLANNED, outcomeOf } from './outcome'
import { drawnStretches } from './picture/layers'

const horizon = exampleHorizon()
const outcome = outcomeOf(horizon, AS_PLANNED)
const stretches = drawnStretches(horizon, outcome)
const onDay = (day: number) => dayStanding(horizon, outcome, stretches, day)

describe('dayStanding', () => {
  it('says what is held, owed and due on a day', () => {
    // Mar 16: the $80 internet bill has just left, with 4 of 10 days of spending money to go.
    expect(onDay(6)).toMatchObject({
      date: '2026-03-16',
      funCents: 20_800,
      due: [{ name: 'Internet', cents: 8_000 }],
      tightest: false,
      shortCents: 0,
    })
    expect(onDay(6).heldCents).toBe(20_800 + (132_000 - 52_000) * 0.4)
    expect(onDay(6).owedCents).toBeLessThan(600_000)
  })

  it('marks the tightest paycheck, and one that falls short', () => {
    expect(onDay(12)).toMatchObject({ tightest: true, shortCents: 15_000, due: [] })
    expect(firstShort(stretches)?.startDay).toBe(10)
  })

  it('has nothing to say of the days without a pay schedule', () => {
    const bare = exampleHorizon({ paychecks: null, ahead: null, later: null })
    const plain = outcomeOf(bare, AS_PLANNED)
    expect(dayStanding(bare, plain, [], 0)).toEqual({
      date: '2026-03-10',
      heldCents: 0,
      owedCents: 0,
      funCents: 0,
      due: [],
      tightest: false,
      shortCents: 0,
    })
    expect(firstShort([])).toBeUndefined()
  })
})

describe('monthStanding', () => {
  it('names what the free money is working on', () => {
    expect(monthStanding(horizon, outcome, 0)).toMatchObject({
      date: '2026-03-01',
      owedCents: 600_000,
      savedCents: 0,
      monthlyCents: 110_000,
      nextId: 'cards',
    })
    const { trip } = outcome.ahead!.now.doneIn
    expect(monthStanding(horizon, outcome, trip!).nextId).toBe('fund')
  })

  it('stays at the end once everything is done', () => {
    expect(monthStanding(horizon, outcome, 500)).toMatchObject({ owedCents: 0, nextId: null })
  })
})
