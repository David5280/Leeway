import { describe, expect, it } from 'vitest'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { retirementOf } from '../../test/planning'
import { paysAt, stoppingWith } from '../retirement/stop'
import { chosenOf, coveredShare, raiseWays, type RaiseWay } from './raiseWays'

const RAISE = 50_000

/** Forty, living on $4,200 a month, with savings that grow, and two cards still owed on. */
function facts(birthYear: number | null = 1986) {
  const horizon = exampleHorizon()
  return {
    horizon: { ...horizon, ahead: { ...horizon.ahead!, usual: usualLeaving(40_000) } },
    retirement: retirementOf(
      {
        ...{ retirementCents: 20_000_000, usualMonthlySpendingCents: 420_000 },
        ...{ foundMonthlyContributionCents: 100_000, pensions: [], paystubKnown: true },
      },
      { birthYear },
    ).plan.facts,
  }
}

describe('raiseWays', () => {
  it('starts from what Retirement says for the age they plan to stop at', () => {
    const given = facts()
    const stopping = stoppingWith(given.retirement, given.horizon, 0)!
    const then = stopping.years.find((year) => year.age === 65)!
    expect(raiseWays(given, RAISE, 0)![0]).toMatchObject({
      ...{ id: 'none', atAge: 65, workAge: stopping.ages.mid },
      ...{ paysCents: paysAt(then), needCents: 420_000 },
    })
  })

  it('covers less living on all of it than with no raise, and most keeping it all', () => {
    const ways = raiseWays(facts(), RAISE, 25_000)!
    expect(ways.map((one) => one.id)).toEqual(['none', 'all', 'some', 'keep'])
    const [none, all, some, keep] = ways.map((one) => one.paysCents / one.needCents)
    expect(all!).toBeLessThan(none!)
    expect(some!).toBeGreaterThan(all!)
    expect(keep!).toBeGreaterThan(some!)
  })

  it('counts what is lived on as wanted later too, and what is kept only once', () => {
    const [none, all, some, keep] = raiseWays(facts(), RAISE, 25_000)!
    expect([none, all, some, keep].map((one) => one!.needCents)).toEqual([
      ...[420_000, 470_000, 445_000, 420_000],
    ])
    expect(all!.paysCents).toBe(none!.paysCents)
  })

  it('pays the debts off sooner with what is kept, and no sooner with what is lived on', () => {
    const [none, all, some, keep] = raiseWays(facts(), RAISE, 25_000)!
    expect(all!.debtsGoneIn).toBe(none!.debtsGoneIn)
    expect(some!.debtsGoneIn!).toBeLessThan(none!.debtsGoneIn!)
    expect(keep!.debtsGoneIn!).toBeLessThanOrEqual(some!.debtsGoneIn!)
  })

  it('says each way once when the part chosen is all of it or none', () => {
    const ids = (lived: number) => raiseWays(facts(), RAISE, lived)!.map((one) => one.id)
    expect(ids(0)).toEqual(['none', 'all', 'keep'])
    expect(ids(RAISE)).toEqual(['none', 'all', 'keep'])
    expect(chosenOf(raiseWays(facts(), RAISE, 0)!, 0).id).toBe('keep')
    expect(chosenOf(raiseWays(facts(), RAISE, RAISE)!, RAISE).id).toBe('all')
  })

  it('has none while an age, a living cost or a plan is missing', () => {
    expect(raiseWays(facts(null), RAISE, 0)).toBeNull()
    const { horizon, retirement } = facts()
    const unspent = { ...retirement, usualMonthlySpendingCents: null }
    expect(raiseWays({ horizon, retirement: unspent }, RAISE, 0)).toBeNull()
    expect(raiseWays({ horizon: exampleHorizon({ ahead: null }), retirement }, RAISE, 0)).toBeNull()
  })

  it('knows no end to debts a month never gets to', () => {
    const given = facts()
    const short = { ...given.horizon.ahead, usual: usualLeaving(-10_000) }
    const [none] = raiseWays({ ...given, horizon: { ...given.horizon, ahead: short } }, 5_000, 0)!
    expect(none!.debtsGoneIn).toBeNull()
  })
})

describe('coveredShare', () => {
  it('is never more than all of it', () => {
    const way = (paysCents: number) => ({ paysCents, needCents: 400_000 }) as RaiseWay
    expect(coveredShare(way(100_000))).toBe(0.25)
    expect(coveredShare(way(900_000))).toBe(1)
  })
})
