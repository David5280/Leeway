// Sharing a tab's cards between columns (columns.ts): two, as a laptop has, and three or four on a big screen.

import { describe, expect, it } from 'vitest'
import { columnsFor, MAX_COLUMNS, MIN_COLUMN, placeBlocks, type Block } from './columns'

const card = (height: number): Block => ({ height, across: false })
const across = (height: number): Block => ({ height, across: true })
const GAP = 24

describe('placeBlocks', () => {
  it('stacks each column on its own, so a short card leaves no hole beside a tall one', () => {
    // A short chart, a tall list of budgets, then two more cards.
    const { placements, height } = placeBlocks(
      [across(60), across(300), card(400), card(1000), card(300), card(280)],
      GAP,
      2,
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
    const { placements, height } = placeBlocks(blocks, 0, 2)
    const columnHeight = (column: 0 | 1) =>
      blocks.reduce((sum, b, i) => sum + (placements[i]!.column === column ? b.height : 0), 0)
    expect([columnHeight(0), columnHeight(1)]).toEqual([200, 200])
    expect(height).toBe(200)
    expect(placements[0]).toEqual({ column: 0, top: 0 })
  })

  it('starts on the left and keeps reading order down each column', () => {
    const { placements } = placeBlocks([card(100), card(100), card(100), card(100)], GAP, 2)
    expect(placements.map((p) => p.column)).toEqual([0, 1, 0, 1])
    expect(placements.map((p) => p.top)).toEqual([0, 0, 100 + GAP, 100 + GAP])
  })

  it('starts a card that runs across below both columns', () => {
    const { placements } = placeBlocks([card(100), card(300), across(50), card(80)], GAP, 2)
    expect(placements[2]).toEqual({ column: null, top: 300 + GAP })
    expect(placements[3]).toEqual({ column: 0, top: 300 + GAP + 50 + GAP })
  })

  it('gives a card that shows nothing no space', () => {
    const { placements, height } = placeBlocks([card(0), card(100), card(100)], GAP, 2)
    expect(placements.map((p) => p.top)).toEqual([0, 0, 0])
    expect(height).toBe(100)
  })

  it('falls back to the shorter column for a very long run', () => {
    const blocks = Array.from({ length: 14 }, (_, i) => card(100 + (i % 3) * 50))
    const { placements } = placeBlocks(blocks, 0, 2)
    expect(placements[0]).toEqual({ column: 0, top: 0 })
    expect(placements[1]).toEqual({ column: 1, top: 0 })
    expect(placements[2]).toEqual({ column: 0, top: 100 })
  })

  it('keeps each card in the column it was given, moving only the tops', () => {
    // Balanced, the first card would go right of the tall one; kept, it stays put.
    const { placements } = placeBlocks([across(40), card(900), card(700)], GAP, 2, [null, 0, 1])
    expect(placements).toEqual([
      { column: null, top: 0 },
      { column: 0, top: 40 + GAP },
      { column: 1, top: 40 + GAP },
    ])
  })

  it('shares the cards out afresh when the kept columns are for other cards', () => {
    const { placements } = placeBlocks([card(100), card(100)], GAP, 2, [0])
    expect(placements.map((p) => p.column)).toEqual([0, 1])
  })

  it('has nothing to place on an empty page', () => {
    expect(placeBlocks([], GAP, 2)).toEqual({ placements: [], height: 0 })
  })
})

describe('placeBlocks in more columns', () => {
  it('levels three columns, each keeping reading order', () => {
    // One tall card beside four short ones: the short ones share two columns.
    const blocks = [card(200), card(400), card(200), card(200), card(200)]
    const { placements, height } = placeBlocks(blocks, 0, 3)
    expect(height).toBe(400)
    // The first row fills all three columns, the lead on the left.
    expect(placements.slice(0, 3).map((p) => p.top)).toEqual([0, 0, 0])
    expect(new Set(placements.slice(0, 3).map((p) => p.column))).toEqual(new Set([0, 1, 2]))
    expect(placements[0]!.column).toBe(0)
    // The tall card stands alone; the two short ones go under the other two.
    const tall = placements[1]!.column
    expect(placements.slice(3).map((p) => p.top)).toEqual([200, 200])
    expect(placements.slice(3).some((p) => p.column === tall)).toBe(false)
  })

  it('reads a row of equal cards left to right across four columns', () => {
    const { placements } = placeBlocks(
      Array.from({ length: 8 }, () => card(100)),
      GAP,
      4,
    )
    expect(placements.map((p) => p.column)).toEqual([0, 1, 2, 3, 0, 1, 2, 3])
    expect(placements[4]!.top).toBe(100 + GAP)
  })

  it('falls back to the shortest column when there are too many ways to try', () => {
    // Four columns and seven cards: 4,096 ways.
    const blocks = [card(300), card(100), card(100), card(100), card(100), card(100), card(100)]
    const { placements } = placeBlocks(blocks, 0, 4)
    expect(placements.map((p) => p.column)).toEqual([0, 1, 2, 3, 1, 2, 3])
  })

  it('ends within a pixel of the most level split, however many near ties there are', () => {
    // The tallest column of the best split, found the slow way: every column for every card.
    const lowestEnd = (heights: number[], columns: number): number => {
      let lowest = Infinity
      const place = (i: number, ends: number[]) => {
        if (i === heights.length) {
          lowest = Math.min(lowest, Math.max(...ends))
          return
        }
        for (let c = 0; c < columns; c++) {
          const next = [...ends]
          next[c]! += heights[i]!
          place(i + 1, next)
        }
      }
      place(
        0,
        Array.from({ length: columns }, () => 0),
      )
      return lowest
    }
    // Cards within a few pixels of each other, from a fixed seed.
    let seed = 7
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
    for (let trial = 0; trial < 40; trial++) {
      const columns = 2 + (trial % 2)
      // As many as the search tries in full: twelve in two columns, seven in three.
      const heights = Array.from(
        { length: columns === 2 ? 12 : 7 },
        () => 50 + Math.floor(random() * 6),
      )
      const { height } = placeBlocks(heights.map(card), 0, columns)
      expect(height).toBeLessThanOrEqual(lowestEnd(heights, columns) + 1)
    }
  })

  it('tries every split of seven cards in three columns, and falls back at eight', () => {
    // Seven: one tall card and six short ones, levelled by the search.
    const seven = [card(300), card(100), card(100), card(100), card(100), card(100), card(100)]
    expect(placeBlocks(seven, 0, 3).height).toBe(300)
    // Eight would be 2,187 ways: each card simply goes in the shortest column.
    const eight = [
      card(100),
      card(100),
      card(100),
      card(300),
      card(100),
      card(100),
      card(100),
      card(100),
    ]
    const { placements } = placeBlocks(eight, 0, 3)
    expect(placements.map((p) => p.column)).toEqual([0, 1, 2, 0, 1, 2, 1, 2])
  })

  it('puts a kept card from a column that is gone back on the left', () => {
    const { placements } = placeBlocks([card(100), card(100)], GAP, 2, [0, 2])
    expect(placements.map((p) => p.column)).toEqual([0, 0])
  })
})

describe('columnsFor', () => {
  const GAPS = 24
  const width = (columns: number) => columns * MIN_COLUMN + (columns - 1) * GAPS

  it('fits as many columns as are at least the narrowest width', () => {
    expect(columnsFor(width(3), GAPS)).toBe(3)
    expect(columnsFor(width(3) - 1, GAPS)).toBe(2)
    expect(columnsFor(width(4), GAPS)).toBe(4)
  })

  it('keeps two at the least, as the stylesheet asks, and four at the most', () => {
    expect(columnsFor(0, GAPS)).toBe(2)
    expect(columnsFor(width(9), GAPS)).toBe(MAX_COLUMNS)
  })
})
