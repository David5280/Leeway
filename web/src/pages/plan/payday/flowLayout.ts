// Where every dollar goes, laid out: the money to plan as one stack on the
// left, each line of the paycheck split as a node on the right, and a ribbon
// from its share of the stack to its node. Pure, so the geometry is tested
// alone; DollarFlow.tsx draws it.

/** One thing to place: a source on the left or a line of the split on the right. */
export interface FlowItem {
  key: string
  cents: number
}

/** A source's slice of the left stack. */
export interface PlacedSource {
  key: string
  y: number
  h: number
}

/** A line's ribbon, from the left stack (y0) to its node (y1), and the node it lands in. */
export interface PlacedLine {
  key: string
  /** The ribbon's thickness, the same at both ends: its share of the money. */
  h: number
  y0: number
  y1: number
  nodeY: number
  nodeH: number
}

export interface FlowLayout {
  sources: PlacedSource[]
  lines: PlacedLine[]
  /** The drawing's height: the taller of the stack and the nodes. */
  height: number
}

export interface FlowSize {
  /** The stack's height. */
  stackHeight: number
  /** The least a node may be: room for its name and amount, even when its share is a sliver. */
  minNode: number
  /** Between nodes. */
  gap: number
}

export const FLOW: FlowSize = { stackHeight: 200, minNode: 34, gap: 6 }

/**
 * Lays the sources down the left and the lines down the right, in the order
 * given. Each line's ribbon leaves the stack where the one before it ended,
 * so the money is taken top to bottom, and lands centered in its node.
 * Sources and lines are both scaled to the larger of their two totals, so a
 * split whose musts outrun the money still fits.
 */
export function flowLayout(
  sources: readonly FlowItem[],
  lines: readonly FlowItem[],
  size: FlowSize = FLOW,
): FlowLayout {
  const sum = (items: readonly FlowItem[]) => items.reduce((total, item) => total + item.cents, 0)
  const total = Math.max(sum(sources), sum(lines), 1)
  const scale = size.stackHeight / total
  let stackY = 0
  const placedSources = sources.map((source) => {
    const placed = { key: source.key, y: stackY, h: source.cents * scale }
    stackY += placed.h
    return placed
  })
  let leftY = 0
  let nodeY = 0
  const placedLines = lines.map((line) => {
    const h = line.cents * scale
    const nodeH = Math.max(h, size.minNode)
    const placed = { key: line.key, h, y0: leftY, y1: nodeY + (nodeH - h) / 2, nodeY, nodeH }
    leftY += h
    nodeY += nodeH + size.gap
    return placed
  })
  const nodesBottom = Math.max(0, nodeY - size.gap)
  return {
    sources: placedSources,
    lines: placedLines,
    height: Math.max(size.stackHeight, nodesBottom),
  }
}

/** A ribbon's outline: a band that curves from (x0, y0) to (x1, y1), h thick. */
export function ribbonPath(
  x0: number,
  x1: number,
  line: Pick<PlacedLine, 'h' | 'y0' | 'y1'>,
): string {
  const mid = (x0 + x1) / 2
  const { h, y0, y1 } = line
  return [
    `M${x0},${y0}`,
    `C${mid},${y0} ${mid},${y1} ${x1},${y1}`,
    `L${x1},${y1 + h}`,
    `C${mid},${y1 + h} ${mid},${y0 + h} ${x0},${y0 + h}`,
    'Z',
  ].join(' ')
}

/** The ribbon's center line, which the flowing dashes follow. */
export function ribbonCenter(
  x0: number,
  x1: number,
  line: Pick<PlacedLine, 'h' | 'y0' | 'y1'>,
): string {
  const mid = (x0 + x1) / 2
  const a = line.y0 + line.h / 2
  const b = line.y1 + line.h / 2
  return `M${x0},${a} C${mid},${a} ${mid},${b} ${x1},${b}`
}
