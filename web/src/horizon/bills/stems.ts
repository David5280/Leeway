// Where the Bills picture puts each day's money and its words: one stem a day
// for what leaves checking and events, one beside it for what rides on a card,
// each as tall as its amount. A stem is named only where its words touch
// nothing else, the largest first, since the readout names every one. Pure.

import { textWidth } from '../picture/scale'
import type { Due, DueKind, Weeks } from './weeks'

/** One day's stem: what stands on it, from the line up. */
export interface Stem {
  key: string
  day: number
  onCard: boolean
  due: (Due & { cents: number })[]
  cents: number
}

/** The stems of the weeks ahead; an event with no amount to go by has none. */
export function stemsOf({ paychecks }: Weeks): Stem[] {
  const stems = new Map<string, Stem>()
  for (const due of paychecks.flatMap((one) => one.due)) {
    const { day, cents } = due
    if (!cents) continue
    const onCard = due.kind === 'on_card'
    const key = `${day}-${onCard ? 'card' : 'cash'}`
    const stem = stems.get(key) ?? { key, day, onCard, due: [], cents: 0 }
    stems.set(key, { ...stem, due: [...stem.due, { ...due, cents }], cents: stem.cents + cents })
  }
  return [...stems.values()]
}

/** The color of each kind of money due, by its job (look.css). */
export const DUE_TONE: Record<DueKind, string> = {
  bill: 'bills',
  payment: 'owe',
  on_card: 'ride',
  event: 'fun',
}

/** A stem where it is drawn. */
export interface PlacedStem extends Stem {
  x: number
  top: number
}

export interface StemLabel {
  key: string
  name: string
  cents: number
  x: number
  /** The amount's line; the name's is above it. */
  y: number
}

/** The height of a label's two lines, and what is left free around one. */
const LABEL_HEIGHT = 38
const LABEL_GAP = 8
/** From a stem's top to the bottom of its words. */
const RISE = 12

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

const touch = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** The words of a stem: its one item, or the largest and how many more. */
const nameOf = ({ due }: Stem) =>
  due.length === 1 ? due[0]!.name : `${due[0]!.name} and ${due.length - 1} more`

/** The labels there is room for; `money` writes an amount as the drawing does. */
export function labelsFor(
  stems: PlacedStem[],
  width: number,
  money: (cents: number) => string,
): StemLabel[] {
  const taken: Box[] = []
  return [...stems]
    .sort((a, b) => b.cents - a.cents)
    .flatMap((stem) => {
      const name = nameOf(stem)
      const half = Math.max(textWidth(name), textWidth(money(stem.cents))) / 2
      if (2 * half > width) return []
      const x = Math.min(width - half, Math.max(half, stem.x))
      const bottom = stem.top - RISE
      const box = {
        left: x - half - LABEL_GAP,
        right: x + half + LABEL_GAP,
        top: bottom - LABEL_HEIGHT,
        bottom,
      }
      const crossed = stems.some(
        (one) => one !== stem && one.x > box.left && one.x < box.right && one.top < bottom,
      )
      if (box.top < 0 || crossed || taken.some((one) => touch(one, box))) return []
      taken.push(box)
      return [{ key: stem.key, name, cents: stem.cents, x, y: bottom }]
    })
}
