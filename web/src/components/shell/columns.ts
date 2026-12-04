// Where each card of a tab's page goes in two to four columns on a wide
// screen. Each column is its own stack, so a short card never leaves a hole
// beside a tall one, and the cards are shared out so the columns end as close
// to level as they can. Pure: it takes the cards' heights and returns their
// places; useColumns.ts measures the page and applies them.

/** One card: its height in pixels, and whether it runs across every column. */
export interface Block {
  height: number
  across: boolean
}

/** Where a card sits: its column, from 0 on the left (null runs across all), and its top, in pixels. */
export interface Placement {
  column: number | null
  top: number
}

/** The narrowest a column gets, in pixels: a card's chart and rows still read well at this width. */
export const MIN_COLUMN = 380

/** The most columns a page gets: more makes a screen hard to take in. */
export const MAX_COLUMNS = 4

/**
 * How many columns a page `width` pixels wide holds with `gap` between them:
 * as many as fit at MIN_COLUMN or wider, from two to MAX_COLUMNS. Two is the
 * floor: where the stylesheet gives a page columns at all, it gives two.
 */
export function columnsFor(width: number, gap: number): number {
  const fit = Math.floor((width + gap) / (MIN_COLUMN + gap))
  return Math.min(MAX_COLUMNS, Math.max(2, fit))
}

/** Past this many ways of sharing a run out, trying every one would get slow. */
const MAX_SPLITS = 2048

/** Heights this close (in pixels, after rounding) count as level. */
const LEVEL = 1

/** Each card's column, as a placement gave it: null for one that runs across. */
export type Columns = Placement['column'][]

/** A card of a run, always in one column. */
type Placed = Placement & { column: number }

/** A run's cards placed, and where the run ends. */
interface Stacked {
  placements: Placed[]
  bottom: number
}

/**
 * Places every card in `columns` columns. Cards that run across start below
 * everything before them; between them, each run of cards is shared out
 * between the columns (see splitRun), and each column keeps the cards'
 * reading order. `gap` is the space under every card. Given `keep` (the
 * columns of an earlier placement of the same cards), each card stays in its
 * column and only the tops move, so a card someone is using never jumps
 * across the page. Returns the places, in the cards' order, and the height
 * of the whole.
 */
export function placeBlocks(
  blocks: Block[],
  gap: number,
  columns: number,
  keep?: Columns,
): { placements: Placement[]; height: number } {
  const kept = keep?.length === blocks.length ? keep : null
  const placements: Placement[] = []
  let top = 0
  let run: Block[] = []
  const closeRun = () => {
    const first = placements.length
    const placed = kept
      ? stack(run, gap, top, columns, (_, i) => keptColumn(kept[first + i], columns))
      : splitRun(run, gap, top, columns)
    placements.push(...placed.placements)
    top = placed.bottom
    run = []
  }
  for (const block of blocks) {
    if (!block.across) {
      run.push(block)
      continue
    }
    closeRun()
    placements.push({ column: null, top })
    top += spaceFor(block, gap)
  }
  closeRun()
  // The last card's gap is no part of the page.
  return { placements, height: Math.max(0, top - gap) }
}

/** A kept column, or the left one when the card ran across before or the column is gone. */
function keptColumn(column: number | null | undefined, columns: number): number {
  return typeof column === 'number' && column < columns ? column : 0
}

/** A card's height plus the gap under it; a card that shows nothing takes no space. */
function spaceFor(block: Block, gap: number): number {
  return block.height > 0 ? block.height + gap : 0
}

/**
 * Shares a run of cards out between the columns, from `top` down. Every way
 * is tried (the first card always starts on the left, as a reader looks
 * first), keeping the one whose tallest column is shortest; between equally
 * good ones, the one that puts cards higher up in reading order wins. A run
 * with too many ways to try falls back to the usual masonry rule: each card
 * into the shortest column.
 */
function splitRun(run: Block[], gap: number, top: number, columns: number): Stacked {
  if (run.length === 0) return { placements: [], bottom: top }
  // Each card after the first goes in any column: columns^(cards - 1) ways.
  const ways = columns ** (run.length - 1)
  if (ways > MAX_SPLITS) return stack(run, gap, top, columns, shortestFirst)

  // Way w puts card i (from 1) in the column of w's digit i - 1, counted in base `columns`.
  const tried = Array.from({ length: ways }, (_, way) =>
    stack(run, gap, top, columns, (_, i) =>
      i === 0 ? 0 : Math.floor(way / columns ** (i - 1)) % columns,
    ),
  )
  // Two passes, so "level" is measured from the lowest end of all, not from
  // whichever split was best so far, which could creep a pixel at a time.
  const lowest = Math.min(...tried.map((split) => split.bottom))
  let best = tried[0]!
  let bestOrder = Infinity
  for (const split of tried) {
    if (split.bottom > lowest + LEVEL) continue
    const order = orderCost(split.placements, columns)
    if (order < bestOrder) {
      best = split
      bestOrder = order
    }
  }
  return best
}

/** The usual masonry choice: the shortest column, the leftmost on a tie. */
function shortestFirst(heights: number[]): number {
  return heights.indexOf(Math.min(...heights))
}

/** Stacks the run's cards from `top`, each in the column `pick` names. */
function stack(
  run: Block[],
  gap: number,
  top: number,
  columns: number,
  pick: (heights: number[], index: number) => number,
): Stacked {
  const heights = Array.from({ length: columns }, () => top)
  const placements = run.map((block, index): Placed => {
    const column = pick(heights, index)
    const at = heights[column]!
    heights[column] = at + spaceFor(block, gap)
    return { column, top: at }
  })
  return { placements, bottom: Math.max(...heights) }
}

/**
 * How far a split is from reading order: each card's top, weighted so the
 * earlier cards count most. At the same height a column further right counts
 * a fraction of a pixel lower, so a row reads left to right. Lower is better.
 */
function orderCost(placements: Placed[], columns: number): number {
  return placements.reduce(
    (cost, p, i) => cost + (p.top + p.column / columns) * (placements.length - i),
    0,
  )
}
