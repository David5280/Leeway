import { describe, expect, it } from 'vitest'
import { examplePaycheckYear } from '../../test/paycheckYear'
import { expectedCosts, helpOf, monthStarts, roomiest } from './yearAhead'

const year = examplePaycheckYear()
const on = (payday: string) => year.paychecks.find((one) => one.payday === payday)!

describe('roomiest', () => {
  it('is the near paycheck with the most left once it has helped a later one', () => {
    // May 15 leaves as much, but keeps more of it for two paychecks that fall short.
    expect(roomiest(year)).toEqual({ payday: '2026-04-17', cents: 125_000 })
  })

  it('is none when no paycheck near has room', () => {
    const paychecks = year.paychecks.map((one) => ({ ...one, freeCents: -1 }))
    expect(roomiest({ ...year, paychecks, kept: [] })).toBeNull()
  })
})

describe('helpOf', () => {
  it('says what a paycheck keeps for others, and what others keep for it', () => {
    expect(helpOf(year, on('2026-05-15'))).toEqual({
      ...{ keepsCents: 35_000, helpedCents: 0, missingCents: 0 },
    })
    expect(helpOf(year, on('2026-06-12'))).toEqual({
      ...{ keepsCents: 0, helpedCents: 20_000, missingCents: 0 },
    })
  })

  it('says what nothing covers', () => {
    expect(helpOf({ ...year, kept: [] }, on('2026-06-12')).missingCents).toBe(20_000)
  })
})

describe('expectedCosts', () => {
  it('names each once with all it comes to, though several paychecks share it', () => {
    const club = { name: 'Club', date: '2026-07-01', amountCents: 79_500, expected: true as const }
    const holidays = {
      ...{ name: 'Holidays', date: '2026-11-20', through: '2026-12-25', amountCents: 200_000 },
      expected: true as const,
    }
    const costs = expectedCosts(examplePaycheckYear([], [club, holidays]))
    expect(costs).toEqual([club, expect.objectContaining({ name: 'Holidays', date: '2026-11-20' })])
    expect(costs[1]!.amountCents).toBe(200_000)
  })
})

describe('monthStarts', () => {
  it('is the first paycheck of each month', () => {
    // March has one paycheck here, April two and May three.
    expect(monthStarts(year.paychecks).slice(0, 4)).toEqual([0, 1, 3, 6])
  })
})
