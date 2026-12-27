import { describe, expect, it } from 'vitest'
import { acrossYear, biggest, monthsWithOne, nearestTo, type BigThing } from './bigStems'

const thing = (date: string, amountCents = 25_000): BigThing => ({
  ...{ id: date, accountId: 'card', name: 'Big TV Store', date, amountCents },
})

describe('acrossYear', () => {
  it('goes from the first day to the last, a little in from each end', () => {
    expect(acrossYear('2026-01-01', 2026, 408)).toBe(4)
    expect(acrossYear('2026-12-31', 2026, 408)).toBe(404)
    // The middle day of 365.
    expect(acrossYear('2026-07-02', 2026, 408)).toBe(204)
  })
})

describe('nearestTo', () => {
  it('picks the closest one, the first of two on a day', () => {
    const things = [thing('2026-01-10'), thing('2026-06-01'), thing('2026-06-01')]
    expect(nearestTo(things, 2026, 0, 400)).toBe(0)
    expect(nearestTo(things, 2026, 400, 400)).toBe(1)
  })
})

describe('what to name', () => {
  it('takes the five biggest, the most first, and leaves the list as it was', () => {
    const things = [1, 6, 3, 5, 2, 4].map((n) => thing(`2026-0${n}-01`, n * 10_000))
    expect(biggest(things).map((one) => one.amountCents)).toEqual([
      60_000, 50_000, 40_000, 30_000, 20_000,
    ])
    expect(things[0]!.amountCents).toBe(10_000)
  })

  it('counts the months that had one', () => {
    const things = [thing('2026-01-02'), thing('2026-01-30'), thing('2026-02-01')]
    expect(monthsWithOne(things)).toBe(2)
  })
})
