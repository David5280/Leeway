import { describe, expect, it } from 'vitest'
import { CARDS } from '../../../server/src/domain/horizon/ahead'
import { exampleHorizon } from '../test/horizon'
import { AS_PLANNED, movedTo, outcomeOf, paysDifferently } from './outcome'

const horizon = exampleHorizon()

describe('outcomeOf', () => {
  it('is the plan the server sent until the owner changes something', () => {
    const planned = outcomeOf(horizon, AS_PLANNED)
    expect(planned.changed).toBe(false)
    expect(paysDifferently(planned)).toBe(false)
    expect(planned.owedCents).toBe(800_000)
    expect(planned.ahead!.now).toEqual(horizon.ahead!.plan)
    expect(planned.spareCents).toEqual(horizon.paychecks!.spareCents)
    expect(planned.tightest).toBe(horizon.paychecks!.tightest)
    expect(planned.addedBand).toEqual(horizon.later!.addedBand)
  })

  it('costs interest and time to send the cards less', () => {
    const less = outcomeOf(horizon, { ...AS_PLANNED, toCardsCents: 50_000 })
    expect(less.changed).toBe(true)
    expect(paysDifferently(less)).toBe(true)
    expect(less.planToCardsCents).toBe(200_000)
    expect(less.ahead!.now.interestCents).toBeGreaterThan(less.ahead!.planned.interestCents)
    // The card that was to be cleared is due again later, so a paycheck keeps less.
    expect(less.paidOff.size).toBe(0)
    expect(less.spareCents[2]).toBeLessThan(horizon.paychecks!.spareCents[2]!)
  })

  it('takes a splurge from fun money before anything else moves', () => {
    const small = outcomeOf(horizon, { ...AS_PLANNED, splurgeCents: 30_000 })
    expect(small.changed).toBe(true)
    expect(small.share.funCents).toBe(22_000)
    expect(paysDifferently(small)).toBe(false)
  })

  it('goes down the list in the owner’s order', () => {
    const order = ['trip', CARDS, 'fund', 'roof']
    const first = outcomeOf(horizon, { ...AS_PLANNED, order })
    expect(first.ahead!.order).toEqual(order)
    expect(first.ahead!.now.doneIn.trip).toBeLessThan(first.ahead!.planned.doneIn.trip!)
  })

  it('still shares today’s money when there is too little to plan from', () => {
    const bare = exampleHorizon({ paychecks: null, ahead: null, later: null })
    expect(outcomeOf(bare, AS_PLANNED)).toMatchObject({
      share: { toCardsCents: 200_000, funCents: 52_000 },
      owedCents: 0,
      ahead: null,
      spareCents: [],
      tightest: null,
      addedBand: null,
      usualAddedBand: null,
    })
  })

  it('has nothing to add by retirement without a birth year', () => {
    expect(outcomeOf(exampleHorizon({ later: null }), AS_PLANNED).addedBand).toBeNull()
  })
})

describe('movedTo', () => {
  it('moves an entry, and keeps it within the list', () => {
    expect(movedTo(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(movedTo(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c'])
    expect(movedTo(['a', 'b', 'c'], 'a', -4)).toEqual(['a', 'b', 'c'])
    expect(movedTo(['a', 'b', 'c'], 'a', 9)).toEqual(['b', 'c', 'a'])
  })
})
