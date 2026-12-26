// The Horizon's shared sizes: how many pixels a dollar is, so money held and
// money owed can be compared by eye across the first two parts of the picture,
// and how wide each part is. Pure.

/** Room for the money held above the baseline and owed below it, at each size of picture. */
const ROOM = {
  wide: { held: 170, owed: 330, top: 62 },
  narrow: { held: 128, owed: 200, top: 60 },
} as const

/** The least room kept under the baseline, for the names of what is due. */
const LEAST_BELOW = 34

export interface MoneyScale {
  /** Pixels per cent above the baseline, and below it. */
  held: number
  owed: number
  /** Whether what is owed had to be drawn smaller than what is held to fit. */
  owedShrunk: boolean
  /** The baseline's place from the top, and the height of the whole drawing. */
  baseline: number
  height: number
}

/** The scale that fits the most held at once and the most owed. */
export function moneyScale(mostHeld: number, mostOwed: number, wide: boolean): MoneyScale {
  const room = wide ? ROOM.wide : ROOM.narrow
  const held = room.held / Math.max(1, mostHeld)
  const fits = room.owed / Math.max(1, mostOwed)
  const owed = Math.min(held, fits)
  const baseline = room.top + room.held
  const below = Math.max(LEAST_BELOW, mostOwed * owed + 12)
  return { held, owed, owedShrunk: fits < held, baseline, height: Math.round(baseline + below) }
}

/** Places `value` of `from`..`to` between two pixels, never outside them. */
export function place(value: number, from: number, to: number, left: number, right: number) {
  const part = to === from ? 0 : (value - from) / (to - from)
  return left + Math.min(1, Math.max(0, part)) * (right - left)
}

/** Space a letter takes, a little wide of the truth, so what is judged to fit always does. */
const LETTER_WIDTH = 7.5

/** About how wide a line of the picture's text is, in pixels. */
export const textWidth = (text: string): number => text.length * LETTER_WIDTH

/** From one line of the picture's text to the next, so neither touches the other. */
export const LINE_GAP = 19

/** The least space between two names on one line. */
const BETWEEN_NAMES = 6

/**
 * How many places apart names under a drawing stand, so none runs into the
 * next. `starts` holds where each place begins, as the places may be uneven.
 */
export function labelEvery(names: string[], starts: number[]): number {
  const longest = Math.max(...names.map(textWidth)) + BETWEEN_NAMES
  const fits = (every: number) =>
    starts.every(
      (start, nth) => nth % every !== 0 || (starts[nth + every] ?? Infinity) - start >= longest,
    )
  // The first name alone always fits.
  return starts.findIndex((_, nth) => fits(nth + 1)) + 1
}

/** A name cut to the room it has, with an ellipsis where it was cut. */
export function shortened(name: string, room: number): string {
  if (textWidth(name) <= room) return name
  const letters = Math.max(1, Math.floor(room / LETTER_WIDTH) - 1)
  return `${name.slice(0, letters).trimEnd()}…`
}

/**
 * Room a finger needs around anything that can be dragged, each way from its
 * middle: half of 44px and one more, since a drawing's places fall between pixels.
 */
export const REACH = 23

const tenth = (value: number) => Math.round(value * 10) / 10

/** An SVG path through points, to one decimal: enough for a sharp edge, and short. */
export function linePath(points: [x: number, y: number][]): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${tenth(x)} ${tenth(y)}`).join('')
}

/** The filled shape between a top edge and a bottom one, both left to right. */
export function areaPath(top: [number, number][], bottom: [number, number][]): string {
  return `${linePath([...top, ...[...bottom].reverse()])}Z`
}
