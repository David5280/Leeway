// Where each card of a tab's page goes in two columns on a wide screen. Each
// column is its own stack, so a short card never leaves a hole beside a tall
// one, and the cards are shared out so the two columns end as close to level
// as they can. Pure: it takes the cards' heights and returns their places;
// useColumns.ts measures the page and applies them.

/** One card: its height in pixels, and whether it runs across both columns. */
export interface Block {
  height: number
  across: boolean
}

/** Where a card sits: its column (null runs across both) and its top, in pixels. */
export interface Placement {
  column: 0 | 1 | null
  top: number
}

/** Past this many cards between two that run across, trying every split would get slow. */
const MAX_SEARCHED = 12

/** Heights this close (in pixels, after rounding) count as level. */
const LEVEL = 1

/** Each card's column, as a placement gave it: null for one that runs across. */
export type Columns = Placement['column'][]

/**
 * Places every card. Cards that run across start below everything before
 * them; between them, each run of cards is split between the two columns
 * (see splitRun), and each column keeps the cards' reading order. `gap` is
 * the space under every card. Given `keep` (the columns of an earlier
 * placement of the same cards), each card stays in its column and only the
 * tops move, so a card someone is using never jumps across the page.
 * Returns the places, in the cards' order, and the height of the whole.
 */
export function placeBlocks(
  blocks: Block[],
  gap: number,
  keep?: Columns,
): { placements: Placement[]; height: number } {
  const kept = keep?.length === blocks.length ? keep : null
  const placements: Placement[] = []
  let top = 0
  let run: Block[] = []
  const closeRun = () => {
    const first = placements.length
    const placed = kept
      ? stack(run, gap, top, (_, i) => (kept[first + i] === 1 ? 1 : 0))
      : splitRun(run, gap, top)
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

/** A card's height plus the gap under it; a card that shows nothing takes no space. */
function spaceFor(block: Block, gap: number): number {
  return block.height > 0 ? block.height + gap : 0
}

/**
 * Splits a run of cards between the columns, from `top` down. Every split is
 * tried (the first card always starts on the left, as a reader looks first),
 * keeping the one whose taller column is shortest; between equally good ones,
 * the one that puts cards higher up in reading order wins. A very long run
 * falls back to the usual masonry rule: each card into the shorter column.
 */
function splitRun(
  run: Block[],
  gap: number,
  top: number,
): { placements: Placement[]; bottom: number } {
  if (run.length === 0) return { placements: [], bottom: top }
  if (run.length > MAX_SEARCHED) return stack(run, gap, top, shorterFirst)

  let best = stack(run, gap, top, () => 0)
  let bestOrder = orderCost(best.placements)
  // Bit i set puts card i in the right column; bit 0 stays clear.
  for (let mask = 2; mask < 1 << run.length; mask += 2) {
    const tried = stack(run, gap, top, (_, i) => ((mask >> i) & 1) as 0 | 1)
    const order = orderCost(tried.placements)
    const level = Math.abs(tried.bottom - best.bottom) <= LEVEL
    if ((!level && tried.bottom < best.bottom) || (level && order < bestOrder)) {
      best = tried
      bestOrder = order
    }
  }
  return best
}

/** The usual masonry choice: the shorter column, the left one on a tie. */
function shorterFirst(heights: [number, number]): 0 | 1 {
  return heights[1] < heights[0] ? 1 : 0
}

/** Stacks the run's cards from `top`, each in the column `pick` names. */
function stack(
  run: Block[],
  gap: number,
  top: number,
  pick: (heights: [number, number], index: number) => 0 | 1,
): { placements: Placement[]; bottom: number } {
  const heights: [number, number] = [top, top]
  const placements = run.map((block, index): Placement => {
    const column = pick(heights, index)
    const placement = { column, top: heights[column] }
    heights[column] += spaceFor(block, gap)
    return placement
  })
  return { placements, bottom: Math.max(...heights) }
}

/**
 * How far a split is from reading order: each card's top, weighted so the
 * earlier cards count most. At the same height the right column counts half
 * a pixel lower, so a row reads left to right. Lower is better.
 */
function orderCost(placements: Placement[]): number {
  return placements.reduce(
    (cost, p, i) => cost + (p.top + (p.column === 1 ? 0.5 : 0)) * (placements.length - i),
    0,
  )
}
