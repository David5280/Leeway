// Sharing a tab's cards between two columns (columns.ts).

import { describe, expect, it } from 'vitest'
import { placeBlocks, type Block } from './columns'

const card = (height: number): Block => ({ height, across: false })
const across = (height: number): Block => ({ height, across: true })
const GAP = 24

describe('placeBlocks', () => {
  it('stacks each column on its own, so a short card leaves no hole beside a tall one', () => {
    // A short chart, a tall list of budgets, then two more cards.
    const { placements, height } = placeBlocks(
      [across(60), across(300), card(400), card(1000), card(300), card(280)],
      GAP,
    )
    const start = 60 + GAP + 300 + GAP
    expect(placements).toEqual([
      { column: null, top: 0 },
      { column: null, top: 60 + GAP },
      { column: 0, top: start },
      { column: 1, top: start },
      // The two short cards go under the short one, one after the other.
      { column: 0, top: start + 400 + GAP },
      { column: 0, top: start + 400 + GAP + 300 + GAP },
    ])
    // Left: 400 + 300 + 280 and two gaps; right: 1000. Level to within a card's gap.
    expect(height).toBe(start + 1028)
  })

  it('ends the columns as level as the cards allow, not just each card into the shorter column', () => {
    // Each into the shorter column would end at 300 against 100; two short ones on the left level it.
    const blocks = [card(100), card(100), card(200)]
    const { placements, height } = placeBlocks(blocks, 0)
    const columnHeight = (column: 0 | 1) =>
      blocks.reduce((sum, b, i) => sum + (placements[i]!.column === column ? b.height : 0), 0)
    expect([columnHeight(0), columnHeight(1)]).toEqual([200, 200])
    expect(height).toBe(200)
    expect(placements[0]).toEqual({ column: 0, top: 0 })
  })

  it('starts on the left and keeps reading order down each column', () => {
    const { placements } = placeBlocks([card(100), card(100), card(100), card(100)], GAP)
    expect(placements.map((p) => p.column)).toEqual([0, 1, 0, 1])
    expect(placements.map((p) => p.top)).toEqual([0, 0, 100 + GAP, 100 + GAP])
  })

  it('starts a card that runs across below both columns', () => {
    const { placements } = placeBlocks([card(100), card(300), across(50), card(80)], GAP)
    expect(placements[2]).toEqual({ column: null, top: 300 + GAP })
    expect(placements[3]).toEqual({ column: 0, top: 300 + GAP + 50 + GAP })
  })

  it('gives a card that shows nothing no space', () => {
    const { placements, height } = placeBlocks([card(0), card(100), card(100)], GAP)
    expect(placements.map((p) => p.top)).toEqual([0, 0, 0])
    expect(height).toBe(100)
  })

  it('falls back to the shorter column for a very long run', () => {
    const blocks = Array.from({ length: 14 }, (_, i) => card(100 + (i % 3) * 50))
    const { placements } = placeBlocks(blocks, 0)
    expect(placements[0]).toEqual({ column: 0, top: 0 })
    expect(placements[1]).toEqual({ column: 1, top: 0 })
    expect(placements[2]).toEqual({ column: 0, top: 100 })
  })

  it('keeps each card in the column it was given, moving only the tops', () => {
    // Balanced, the first card would go right of the tall one; kept, it stays put.
    const { placements } = placeBlocks([across(40), card(900), card(700)], GAP, [null, 0, 1])
    expect(placements).toEqual([
      { column: null, top: 0 },
      { column: 0, top: 40 + GAP },
      { column: 1, top: 40 + GAP },
    ])
  })

  it('shares the cards out afresh when the kept columns are for other cards', () => {
    const { placements } = placeBlocks([card(100), card(100)], GAP, [0])
    expect(placements.map((p) => p.column)).toEqual([0, 1])
  })

  it('has nothing to place on an empty page', () => {
    expect(placeBlocks([], GAP)).toEqual({ placements: [], height: 0 })
  })
})
