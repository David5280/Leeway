// Everyday spending as days (domain/spendingDays.ts): what each held, and what
// a day usually costs. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import {
  daysOf,
  lengthOf,
  spentIn,
  usualADay,
  type SpendingDay,
} from '../src/domain/spendingDays.js'
import { addDays } from '../src/lib/dates.js'

/** `count` days from `start`, each with `cents` on food. */
const foodDays = (start: string, count: number, cents: number): SpendingDay[] =>
  Array.from({ length: count }, (_, i) => ({
    date: addDays(start, i),
    spent: [{ categoryId: 'food', cents }],
  }))

describe('daysOf', () => {
  it('gives each day only what it added, a refund below zero', () => {
    const soFar = [
      new Map([['food', 2_000]]),
      new Map([['food', 2_000]]),
      new Map<string | null, number>([
        ['food', 1_500],
        [null, 700],
      ]),
    ]
    expect(daysOf('2026-11-13', soFar)).toEqual([
      { date: '2026-11-13', spent: [{ categoryId: 'food', cents: 2_000 }] },
      { date: '2026-11-14', spent: [] },
      {
        date: '2026-11-15',
        spent: [
          { categoryId: 'food', cents: -500 },
          { categoryId: null, cents: 700 },
        ],
      },
    ])
  })
})

describe('spentIn', () => {
  it('adds the days up by category', () => {
    const days = [
      ...foodDays('2026-10-01', 2, 1_000),
      { date: '2026-10-03', spent: [{ categoryId: null, cents: 300 }] },
    ]
    expect([...spentIn(days)]).toEqual([
      ['food', 2_000],
      [null, 300],
    ])
  })
})

describe('usualADay', () => {
  it('has nothing to go on without days, or with fewer than four weeks of them', () => {
    expect(usualADay([], '2026-10-01', [])).toBeNull()
    expect(usualADay(foodDays('2026-09-04', 27, 1_000), '2026-10-01', [])).toBeNull()
    expect(usualADay(foodDays('2026-09-03', 28, 1_000), '2026-10-01', [])?.get('food')).toBe(1_000)
  })

  it('goes by the latest eight weeks', () => {
    const days = [...foodDays('2026-07-01', 36, 9_000), ...foodDays('2026-08-06', 56, 1_000)]
    expect(usualADay(days, '2026-10-01', [])?.get('food')).toBe(1_000)
  })

  it('leaves out the holidays and one-off purchases', () => {
    // Usual days until the holidays start on Nov 20, then dear ones.
    const days = [...foodDays('2026-10-01', 50, 1_000), ...foodDays('2026-11-20', 30, 9_000)]
    days[10] = { date: '2026-10-11', spent: [{ categoryId: 'food', cents: 91_000 }] }
    const couch = { date: '2026-10-11', categoryId: 'food', cents: 90_000 }
    const beforeAll = { date: '2026-08-01', categoryId: 'food', cents: 90_000 }
    expect(usualADay(days, '2026-12-20', [couch, beforeAll])?.get('food')).toBe(1_000)
  })

  it('never reads below nothing where refunds outran spending', () => {
    expect(usualADay(foodDays('2026-09-01', 30, -100), '2026-10-01', [])?.get('food')).toBe(0)
  })
})

describe('lengthOf', () => {
  it('counts both ends', () => {
    expect(lengthOf({ start: '2026-11-13', end: '2026-11-26' })).toBe(14)
  })
})
