import { describe, expect, it } from 'vitest'
import { monthsWith } from '../../../../server/src/domain/horizon/changedMonth'
import type { AvoidableFee } from '../../../../server/src/domain/avoidableFees'
import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { CLOTHES, EATING_OUT, exampleLately } from '../../test/spendingLately'
import { closerWith, leversOf } from './levers'

const AHEAD = exampleHorizon().ahead!

/** The example's months, with a usual one that leaves this much. */
const usually = (monthlyCents: number, parts: Parameters<typeof usualLeaving>[1] = {}) => ({
  ...AHEAD,
  usual: usualLeaving(monthlyCents, parts),
})

const fee = (totalCents: number, still: boolean): AvoidableFee => ({
  ...{ kind: 'monthly', accountId: 'a', accountName: 'Checking', count: 12, lastOn: '2026-03-01' },
  ...{ totalCents, still },
})
const feesOf = (...fees: AvoidableFee[]) => ({ since: '2025-03-10', totalCents: 0, fees })

describe('leversOf', () => {
  it('finds each place that could give, the one that frees the most first', () => {
    const ahead = usually(60_000, { bigCents: 70_000, sentAwayCents: 27_000 })
    const levers = leversOf(ahead, { lately: exampleLately(), fees: feesOf(fee(24_000, true)) })
    expect(levers.map(({ id }) => id)).toEqual(['big', 'sent', EATING_OUT, CLOTHES, 'fees'])
    expect(levers[0]).toMatchObject({ name: 'Half the big fun purchases', cents: 35_000 })
    expect(levers[2]!.name).toBe('A quarter less on Eating out')
    expect(levers.map(({ see }) => see?.to)).toEqual([
      '/spending/year#big-things',
      undefined,
      `/spending/${EATING_OUT}`,
      `/spending/${CLOTHES}`,
      undefined,
    ])
    expect(levers.at(-1)!.cents).toBe(2_000)
  })

  it('leaves the big purchases out of a quarter less, as half of them is a change of its own', () => {
    const [, , clothes] = exampleLately().categories
    const lately = exampleLately({
      categories: [{ ...clothes!, usualCents: 90_000, usualSmallCents: 30_000 }],
    })
    // A quarter of $300 a two-week stretch, over a month.
    expect(leversOf(AHEAD, { lately })).toMatchObject([{ id: CLOTHES, cents: 16_306 }])
  })

  it('leaves out what has stopped, what is too little to matter, and what is not known', () => {
    const fees = feesOf(fee(60_000, false), fee(6_000, true))
    expect(leversOf(usually(60_000), { fees })).toEqual([])
    expect(leversOf(AHEAD, {})).toEqual([])
    const [, , clothes] = exampleLately().categories
    const unknown = exampleLately({ categories: [{ ...clothes!, usualSmallCents: null }] })
    expect(leversOf(AHEAD, { lately: unknown })).toEqual([])
  })
})

describe('closerWith', () => {
  it('compares at the usual pace, by the look ahead every date comes from', () => {
    const ahead = usually(60_000)
    const [before, after] = [monthsWith(ahead, 0)!, monthsWith(ahead, 30_000)!]
    const closer = closerWith(ahead, 30_000)
    expect(closer.goneIn).toBe(after.doneIn[CARDS])
    expect(closer.monthsSooner).toBe(before.doneIn[CARDS]! - after.doneIn[CARDS]!)
    expect(closer.monthsSooner).toBeGreaterThan(0)
    expect(closer.savedCents).toBeGreaterThan(0)
  })

  it('goes by the plan until a usual month is known', () => {
    expect(monthsWith(AHEAD, 0)).toEqual(AHEAD.plan)
    expect(closerWith(AHEAD, 0)).toEqual({
      goneIn: AHEAD.plan.doneIn[CARDS],
      monthsSooner: 0,
      savedCents: 0,
    })
  })

  it('has nothing to be sooner than when the usual pace never gets there', () => {
    const ahead = usually(-10_000)
    expect(closerWith(ahead, 5_000)).toEqual({ goneIn: null, monthsSooner: null, savedCents: null })
    expect(closerWith(ahead, 80_000)).toMatchObject({ monthsSooner: null, savedCents: null })
    expect(closerWith(ahead, 80_000).goneIn).toBeGreaterThan(0)
  })
})
