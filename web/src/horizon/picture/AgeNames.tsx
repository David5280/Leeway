// The ages named under a drawing of a life ahead. They are given most
// important first: each keeps its place, and one that would touch a name
// already placed is left out.

import { textWidth } from './scale'

export interface AgeName {
  text: string
  /** Where it belongs, in pixels across. */
  at: number
  strong?: boolean
}

const BETWEEN = 6

export function AgeNames({ names, width, y }: { names: AgeName[]; width: number; y: number }) {
  const placed: (AgeName & { half: number })[] = []
  for (const name of names) {
    const half = textWidth(name.text) / 2
    // Kept inside the drawing at either end.
    const at = Math.min(width - half, Math.max(half, name.at))
    if (placed.every((one) => Math.abs(one.at - at) >= one.half + half + BETWEEN)) {
      placed.push({ ...name, at, half })
    }
  }
  return placed.map(({ text, at, strong }) => (
    <text key={text} x={at} y={y} textAnchor="middle" className={strong ? 'hz-strong' : 'hz-quiet'}>
      {text}
    </text>
  ))
}
