import { describe, expect, it } from 'vitest'
import type { NetWorth } from '../../../../server/src/domain/netWorth'
import { pointOn } from '../picture/days'
import { behindOf, behindScale, yearChange } from './behind'

const point = (date: string, assetsCents: number, liabilitiesCents: number) => ({
  date,
  assetsCents,
  liabilitiesCents,
  netWorthCents: assetsCents - liabilitiesCents,
})

const HISTORY = [
  point('2025-01-01', 90_000, 10_000),
  point('2025-08-01', 95_000, 20_000),
  point('2026-03-01', 98_000, 5_000),
]

const worthOf = (history = HISTORY): NetWorth => ({
  assetsCents: 100_000,
  liabilitiesCents: 8_000,
  netWorthCents: 92_000,
  history,
  historyStart: history[0]?.date ?? null,
  estimatedBefore: null,
})

const TODAY = '2026-08-10'

describe('behindOf', () => {
  it('ends with what the accounts hold today', () => {
    const { points, days } = behindOf(worthOf(), TODAY)!
    expect(points).toHaveLength(4)
    expect(points.at(-1)).toEqual(point(TODAY, 100_000, 8_000))
    expect(days).toEqual([0, 212, 424, 586])
  })

  it('takes today from the accounts, never twice', () => {
    const history = [...HISTORY, point(TODAY, 1, 1)]
    expect(behindOf(worthOf(history), TODAY)!.points).toHaveLength(4)
  })

  it('is null with no day before today', () => {
    expect(behindOf(worthOf([]), TODAY)).toBeNull()
    expect(behindOf(worthOf([point(TODAY, 1, 1)]), TODAY)).toBeNull()
  })
})

describe('pointOn', () => {
  const behind = behindOf(worthOf(), TODAY)!

  it('is the last day known by then', () => {
    expect([0, 211, 212, 500, 586].map((day) => pointOn(behind, day))).toEqual([0, 0, 1, 2, 3])
  })

  it('is the first for any day before it', () => {
    expect(pointOn(behind, -30)).toBe(0)
  })
})

describe('yearChange', () => {
  it('compares today with a year ago, both sides', () => {
    expect(yearChange(behindOf(worthOf(), TODAY)!)).toEqual({
      from: HISTORY[1],
      worthCents: 17_000,
      ownedCents: 5_000,
      owedCents: -12_000,
    })
  })

  it('goes back as far as it can when less than a year is known', () => {
    expect(yearChange(behindOf(worthOf(HISTORY.slice(2)), TODAY)!).from).toBe(HISTORY[2])
  })
})

describe('behindScale', () => {
  it('fits both lines on one scale, what is owed drawn from nothing', () => {
    const { worth, owed, perCent } = behindScale(HISTORY, 380)
    expect(worth).toEqual({ least: 75_000, most: 93_000 })
    expect(owed).toEqual({ least: 0, most: 20_000 })
    expect(perCent).toBe(380 / 38_000)
  })

  it('starts a debt that never comes near nothing where it was least', () => {
    const mortgage = [point('2025-01-01', 50, 30), point('2026-01-01', 50, 28)]
    expect(behindScale(mortgage, 100).owed).toEqual({ least: 28, most: 30 })
  })

  it('stands on its own when nothing ever changed', () => {
    const still = [point('2025-01-01', 50, 0), point('2026-01-01', 50, 0)]
    expect(behindScale(still, 100).perCent).toBe(100)
  })
})
