// The money free each month (retirement/freeMoney.ts), with payments that end
// and yearly costs. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import {
  beyondMinimums,
  freeByMonth,
  freeEvenly,
  type FreeMoney,
} from '../src/domain/retirement/freeMoney.js'

const FREE: FreeMoney = { monthlyCents: 50_000, endings: [], costs: [] }
const CAR = { name: 'Car', monthlyCents: 30_000, inMonths: 2 }
const cost = (amountCents: number, inMonths: number) => ({ name: 'Fee', amountCents, inMonths })

const months = (free: Partial<FreeMoney>, count: number) => {
  const freeIn = freeByMonth({ ...FREE, ...free })
  return Array.from({ length: count }, (_, index) => freeIn(index + 1))
}

describe('freeByMonth', () => {
  it('is the same every month, and more once a payment ends', () => {
    expect(months({}, 2)).toEqual([50_000, 50_000])
    expect(months({ endings: [CAR] }, 3)).toEqual([50_000, 50_000, 80_000])
  })

  it('pays a yearly cost in its month, and again a year on', () => {
    const paid = months({ costs: [cost(20_000, 3)] }, 15)
    expect(paid.filter((cents) => cents !== 50_000)).toEqual([30_000, 30_000])
    expect([paid[2], paid[14]]).toEqual([30_000, 30_000])
  })

  it('takes one due this month from the next, the first one planned', () => {
    expect(months({ costs: [cost(20_000, 0)] }, 2)).toEqual([30_000, 50_000])
  })

  it('goes on paying one a month cannot cover', () => {
    const paid = months({ costs: [cost(60_000, 1), cost(70_000, 2)], endings: [CAR] }, 4)
    expect(paid).toEqual([0, 0, 50_000, 80_000])
  })

  it('leaves a month already short as it is, the cost waiting for money', () => {
    expect(months({ monthlyCents: -5_000, costs: [cost(20_000, 1)] }, 2)).toEqual([-5_000, -5_000])
  })

  it('answers for any month first', () => {
    const freeIn = freeByMonth({ ...FREE, costs: [cost(20_000, 2)] })
    expect([freeIn(3), freeIn(2), freeIn(1)]).toEqual([50_000, 30_000, 50_000])
  })
})

describe('beyondMinimums', () => {
  it('is what a month has past the minimums, never below 0', () => {
    expect(beyondMinimums(FREE, 20_000)(1)).toBe(30_000)
    expect(beyondMinimums(FREE, 60_000)(1)).toBe(0)
  })

  it('never pays a cost with the minimums: what the rest cannot cover waits a month', () => {
    const free = { ...FREE, costs: [cost(45_000, 1)] }
    // $300 of the $450 goes in the first month, beside the $200 of minimums, and $150 in the next.
    expect([1, 2, 3].map(beyondMinimums(free, 20_000))).toEqual([0, 15_000, 30_000])
  })
})

describe('freeEvenly', () => {
  it('spreads the yearly costs over the year', () => {
    expect(freeEvenly(FREE)).toBe(50_000)
    expect(freeEvenly({ ...FREE, costs: [cost(60_000, 3), cost(12_000, 9)] })).toBe(44_000)
  })
})
