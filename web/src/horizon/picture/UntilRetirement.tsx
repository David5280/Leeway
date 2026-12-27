// The last part of the picture: the years from the last goal to retirement.
// The shaded fan is a range, the line its middle, both on a scale of their
// own that the title says, since a lifetime's money would dwarf this week's.

import type { LaterPoint } from './later'
import { areaPath, linePath, place, type MoneyScale } from './scale'

export function UntilRetirement({
  fan,
  usual,
  scale,
  width,
  along,
  startLabel,
  endLabel,
}: {
  fan: LaterPoint[]
  /** The middle at the usual pace, a point for each of the fan's; null when it is about the same. */
  usual: number[] | null
  scale: MoneyScale
  width: number
  /** The share of the way looked at, 0 to 1; null while the owner looks elsewhere. */
  along: number | null
  startLabel: string
  endLabel: string
}) {
  const base = scale.height - 34
  const top = 12
  // The usual pace can beat the plan.
  const most = Math.max(1, fan.at(-1)!.high, ...(usual ?? []))
  const point = (cents: number, index: number): [number, number] => [
    place(index, 0, fan.length - 1, 0, width),
    base - (cents / most) * (base - top),
  ]
  const middle = fan.map((one, index) => point(one.mid, index))
  const cursor = along === null ? null : along * width
  return (
    <g className="hz-save">
      <path
        className="hz-fan"
        d={areaPath(
          fan.map((one, index) => point(one.high, index)),
          fan.map((one, index) => point(one.low, index)),
        )}
      />
      <path className="hz-saved-edge" d={linePath(middle)} />
      {usual && <path className="hz-usual-line" d={linePath(usual.map(point))} />}
      <line x1={0} x2={width} y1={base} y2={base} className="hz-baseline" />
      <text x={0} y={base + 22}>
        {startLabel}
      </text>
      <text x={width} y={base + 22} textAnchor="end">
        {endLabel}
      </text>
      {cursor !== null && <line x1={cursor} x2={cursor} y1={top} y2={base} className="hz-cursor" />}
    </g>
  )
}
