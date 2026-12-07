// Whether a finger's sweep across the page means "next section" or "the one
// before", and nothing else. Pure, so useSwipeSections.ts only gathers facts.
//
// A swipe has to be clearly sideways and long enough to be on purpose, so a
// scroll that drifts a little never changes the page. Two places never count:
// near either edge of the screen, where the phone's own back and forward
// gestures live, and anything that scrolls sideways on its own (a chart, a
// strip of chips), which the finger is moving instead.

/** How far, in CSS pixels, a finger has to travel sideways. */
export const SWIPE_DISTANCE = 64

/** How many times its sideways travel must exceed its travel up or down. */
export const SWIPE_RATIO = 2

/** The band, in CSS pixels, at each edge of the screen left to the phone. */
export const EDGE_BAND = 24

/** What useSwipeSections.ts saw of one touch, from where it began to where it lifted. */
export interface Sweep {
  startX: number
  startY: number
  endX: number
  endY: number
  /** The screen's width, to find its right edge. */
  width: number
  /** Whether the touch began on something that scrolls sideways or takes typing. */
  onOwnGesture: boolean
}

/**
 * The step a sweep asks for: 1 for the next section (the finger moved left,
 * pulling the next page in from the right), -1 for the one before, or 0.
 */
export function swipeStep(sweep: Sweep): 1 | -1 | 0 {
  if (sweep.onOwnGesture) return 0
  if (sweep.startX < EDGE_BAND || sweep.startX > sweep.width - EDGE_BAND) return 0
  const across = sweep.endX - sweep.startX
  const down = Math.abs(sweep.endY - sweep.startY)
  if (Math.abs(across) < SWIPE_DISTANCE || Math.abs(across) < down * SWIPE_RATIO) return 0
  return across < 0 ? 1 : -1
}
