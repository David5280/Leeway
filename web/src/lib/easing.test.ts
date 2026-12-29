import { describe, expect, it } from 'vitest'
import { exampleLately } from '../test/spendingLately'
import { easing } from './easing'

const lately = exampleLately()

describe('easing', () => {
  const running = (changes: Partial<typeof lately>, projectedCents: number | null = 65_000) => ({
    ...lately,
    stretches: [...lately.stretches.slice(0, -1), { ...lately.stretches[3]!, projectedCents }],
    ...changes,
  })

  it('asks for no more than the pace ends past, from the biggest thing for fun', () => {
    expect(easing(lately)).toEqual({
      name: 'Eating out',
      usualCents: 5_714,
      days: 10,
      lessCents: 5_000,
      stillPastCents: 0,
    })
  })

  it('says how far past going without it would still leave things', () => {
    expect(easing(running({}, 70_000))).toMatchObject({ lessCents: 5_714, stillPastCents: 4_286 })
  })

  it('asks for nothing when the pace ends inside, or there is no telling', () => {
    expect(easing(running({}, 60_000))).toBeNull()
    expect(easing(running({}, null))).toBeNull()
    const unheld = { ...lately.stretches[3]!, limitCents: null }
    expect(easing({ ...lately, stretches: [unheld] })).toBeNull()
  })

  it('never asks for less food, nor names something too small to help', () => {
    const everyday = lately.categories.filter((one) => one.job !== 'fun')
    expect(easing(running({ categories: everyday }))).toBeNull()
    const small = lately.categories.map((one) => ({ ...one, usualCents: 2_500 }))
    expect(easing(running({ categories: small }))).toBeNull()
    const unknown = lately.categories.map((one) => ({ ...one, usualCents: null }))
    expect(easing(running({ categories: unknown }))).toBeNull()
  })
})
