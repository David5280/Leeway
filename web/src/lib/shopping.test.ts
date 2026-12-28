import { describe, expect, it } from 'vitest'
import { ownChangeText, percentMoved } from './shopping'

describe('percentMoved', () => {
  it('takes a move of a percent or two for the same price', () => {
    expect(percentMoved(10_000, 10_200)).toBe(0)
    expect(percentMoved(10_000, 10_300)).toBe(3)
    expect(percentMoved(10_000, 9_000)).toBe(-10)
  })
})

describe('ownChangeText', () => {
  it('allows for a change of the owner behind a rise, by what the cost is for', () => {
    expect(ownChangeText('internet')).toBe(
      'Part of that can be a change you made, like a faster plan.',
    )
  })
})
