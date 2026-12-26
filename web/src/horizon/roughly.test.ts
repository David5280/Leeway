import { describe, expect, it } from 'vitest'
import { roughly } from './roughly'

describe('roughly', () => {
  it('claims no more than a projection can know', () => {
    expect([29_433_667, 1_234_567, 98_112, -98_112, 0].map(roughly)).toEqual([
      29_400_000, 1_230_000, 98_000, -98_000, 0,
    ])
  })
})
