import { describe, expect, it } from 'vitest'
import { worthMoves as worth } from '../test/worth'
import { movesOf, type WorthMoves } from './worthMoves'

describe('movesOf', () => {
  const steps = (moves: WorthMoves) =>
    movesOf(moves).map(({ fromPercent, widthPercent }) => [fromPercent, widthPercent])

  it('starts each step where the last one ended, on one scale', () => {
    const parts = { marketCents: 800_000, cashCents: 200_000, owedCents: -500_000 }
    expect(steps(worth(parts))).toEqual([
      [0, 80],
      [80, 20],
      [50, 50],
    ])
  })

  it('makes room for a step below where it began', () => {
    const parts = { marketCents: -500_000, cashCents: 0, owedCents: 1_000_000 }
    expect(steps(worth(parts))).toEqual([
      [0, 50],
      [0, 100],
    ])
  })

  it('has no steps when nothing moved', () => {
    expect(steps(worth({ marketCents: 0, cashCents: 0, owedCents: 0 }))).toEqual([])
  })
})
