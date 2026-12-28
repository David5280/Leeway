import { describe, expect, it } from 'vitest'
import { holding, investmentsOf, GROWTH } from '../test/investments'
import { growthByDay, holdingGain } from './investmentGrowth'

describe('holdingGain', () => {
  const fund = holding('fund', { valueCents: 11_000, gainCents: 500 })

  it('goes by its growth, dividends counted, and by what it cost while that is not known', () => {
    const held = investmentsOf('a', { growth: { ...GROWTH, byHolding: { fund: 1_000 } } })
    expect(holdingGain(held, fund)).toEqual({ cents: 1_000, percent: 10 })
    expect(holdingGain(investmentsOf('a'), fund)).toEqual({ cents: 500, percent: 4.8 })
  })

  it('has none for cash, and no percent when nothing of the owner’s is left in it', () => {
    const held = investmentsOf('a')
    expect(holdingGain(held, holding('cash', { gainCents: null }))).toBeNull()
    expect(holdingGain(held, holding('free', { valueCents: 500, gainCents: 500 }))).toEqual({
      ...{ cents: 500, percent: null },
    })
  })
})

describe('growthByDay', () => {
  const on = (date: string, balanceCents: number) => ({ date, balanceCents })

  it('starts at nothing, and draws no jump for a deposit or a withdrawal', () => {
    const growth = {
      ...{ ...GROWTH, since: '2026-09-01', knownFrom: '2026-09-01', putInCents: 130_000 },
      deposits: [
        { date: '2026-10-01', cents: 50_000 },
        { date: '2026-11-01', cents: -20_000 },
      ],
    }
    const past = [
      ...[on('2026-08-31', 5), on('2026-09-15', 101_000), on('2026-10-01', 152_000)],
      on('2026-11-01', 133_000),
    ]
    expect(growthByDay(past, growth)).toEqual([
      { date: '2026-09-01', cents: 0 },
      { date: '2026-09-15', cents: 1_000 },
      { date: '2026-10-01', cents: 2_000 },
      { date: '2026-11-01', cents: 3_000 },
    ])
  })

  it('leaves out the days a deposit could still have been on its way', () => {
    const growth = { ...GROWTH, since: '2026-09-01', knownFrom: '2026-10-01', putInCents: 100_000 }
    const past = [on('2026-09-15', 40_000), on('2026-10-02', 101_000)]
    expect(growthByDay(past, growth)).toEqual([
      { date: '2026-09-01', cents: 0 },
      { date: '2026-10-02', cents: 1_000 },
    ])
  })
})
