import { describe, expect, it } from 'vitest'
import { addDays } from '../../lib/dates'
import { balancesOf, changeSince, LATELY_DAYS, leastLately } from './balances'

const TODAY = '2026-11-17'
const ago = (days: number, balanceCents: number) => ({
  date: addDays(TODAY, -days),
  balanceCents,
})
const lineOf = (...points: ReturnType<typeof ago>[]) =>
  balancesOf({ accountId: 'a', points, estimatedBefore: null }, 30_000, TODAY)

describe('balancesOf', () => {
  it('ends with what the account holds now, not a balance recorded earlier today', () => {
    expect(lineOf(ago(3, 10_000), ago(0, 99))).toEqual({
      points: [ago(3, 10_000), ago(0, 30_000)],
      days: [0, 3],
      estimatedBefore: null,
    })
  })

  it('is null with one day known, or no balance', () => {
    expect(lineOf(ago(0, 10_000))).toBeNull()
    const history = { accountId: 'a', points: [ago(3, 1)], estimatedBefore: null }
    expect(balancesOf(history, null, TODAY)).toBeNull()
  })
})

describe('changeSince', () => {
  it('compares today with the start of the line', () => {
    expect(changeSince(lineOf(ago(200, 45_000), ago(9, 5_000))!)).toEqual({
      from: ago(200, 0).date,
      cents: -15_000,
    })
  })
})

describe('leastLately', () => {
  it('is the lowest balance of the last three months, on the last day it was that low', () => {
    const line = lineOf(ago(200, 1_000), ago(100, 20_000), ago(50, 8_000), ago(20, 8_000))!
    expect(leastLately(line)).toEqual({ date: ago(20, 0).date, cents: 8_000, fromDay: 110 })
  })

  it('counts the balance already held when they start', () => {
    const line = lineOf(ago(200, 1_000), ago(5, 90_000))!
    expect(leastLately(line)!.cents).toBe(1_000)
  })

  it('waits until that many days are known', () => {
    expect(leastLately(lineOf(ago(LATELY_DAYS - 1, 1_000))!)).toBeNull()
  })
})
