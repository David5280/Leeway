// The marks on the spending pace chart (PaceChart.tsx): spending so far, what
// runs past the limit, where it is heading, today, and the steady pace with
// its label.

import { svgNumber } from '../../lib/chartScale'
import { Money } from '../design/Money'
import {
  steadyLabel,
  type Box,
  type PaceLine,
  type PaceState,
  type Point,
  type SteadyLabelSpot,
} from './pace'
import { Guide } from './parts'

/** Spending so far, shaded beneath. */
export function ActualLine({
  points,
  bottom,
  fill,
}: {
  points: Point[]
  bottom: number
  fill: string
}) {
  if (points.length === 0) return null
  const line = points.map((p) => `${svgNumber(p.x)},${svgNumber(p.y)}`).join(' L')
  return (
    <>
      {points.length > 1 && (
        <path
          d={`M${points[0]!.x},${bottom} L${line} L${points.at(-1)!.x},${bottom} Z`}
          fill={fill}
        />
      )}
      <path d={`M${line}`} className="chart-line actual" />
    </>
  )
}

/** From today to where spending is heading; nothing when there is no telling. */
export function ProjectedLine({
  from,
  cents,
  to,
}: {
  from: Point | undefined
  /** The total it is heading for by the end. */
  cents: number | null
  /** Where a total sits at the plot's right edge. */
  to: (cents: number) => Point
}) {
  if (!from || cents === null) return null
  const end = to(cents)
  return <path d={`M${from.x},${from.y} L${end.x},${end.y}`} className="chart-line projected" />
}

/** The part of spending past the limit, in red: its line, and the room between it and the limit. */
export function OverLine({ points, limitY }: { points: Point[]; limitY: number }) {
  const line = points.map((p) => `${svgNumber(p.x)},${svgNumber(p.y)}`).join(' L')
  return (
    <>
      <path
        d={`M${points[0]!.x},${limitY} L${line} L${points.at(-1)!.x},${limitY} Z`}
        fill="var(--tone-problem)"
        fillOpacity={OVER_OPACITY}
      />
      <path d={`M${line}`} className="chart-line problem" />
    </>
  )
}

/** How solid the red past the limit is: plain to see, with the gridlines still showing. */
const OVER_OPACITY = 0.25

/** A thin vertical line at today, named at the top. */
export function TodayMarker({ x, top, bottom }: { x: number; top: number; bottom: number }) {
  return (
    <g aria-hidden="true">
      <line x1={x} x2={x} y1={top - 4} y2={bottom} className="chart-today" />
      <text x={x} y={top - 10} textAnchor="middle" className="chart-axis strong-label">
        Today
      </text>
    </g>
  )
}

/** Where "Steady pace" sits on this chart, or nothing with no budget to climb to. */
export function steadyTextFor(
  pace: PaceLine,
  state: PaceState,
  steady: { from: Point; to: Point },
  plot: { left: number; bottom: number },
  today: Point | undefined,
  spent: Box | undefined,
): SteadyLabelSpot | undefined {
  if (pace.budgetCents <= 0) return undefined
  // Today's dot and the box of its amount, when there is one to keep clear of.
  const avoid = today && spent ? { today, spent } : undefined
  return steadyLabel({
    label: STEADY_LABEL,
    ...steady,
    ...plot,
    labelBelow: (state.projectedCents ?? state.spentCents) > pace.budgetCents,
    avoid,
  })
}

/** The budget line and the steady pace climbing to it, with its label where it usually sits. */
export function SteadyPace({
  from,
  to,
  left,
  right,
  label,
}: {
  from: Point
  to: Point
  left: number
  right: number
  label?: SteadyLabelSpot
}) {
  return (
    <g aria-hidden="true">
      <line x1={left} x2={right} y1={to.y} y2={to.y} className="chart-line budget" />
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="chart-line steady" />
      {label && !label.moved && <SteadyText label={label} />}
    </g>
  )
}

/** The steady pace's label over the spending line, only when it moved off its usual place. */
export function MovedSteadyText({ label }: { label: SteadyLabelSpot | undefined }) {
  return label?.moved ? <SteadyText label={label} halo /> : null
}

/** "Steady pace", turned along the slope; with a halo when it sits over the spending line. */
function SteadyText({ label, halo = false }: { label: SteadyLabelSpot; halo?: boolean }) {
  const { at, offset, angle } = label
  return (
    <text
      x={at.x}
      y={at.y + offset}
      textAnchor="middle"
      transform={`rotate(${svgNumber(angle)} ${at.x} ${at.y})`}
      className={halo ? 'chart-axis halo' : 'chart-axis'}
      aria-hidden={halo || undefined}
    >
      {STEADY_LABEL}
    </text>
  )
}

const STEADY_LABEL = 'Steady pace'

/** Today's spending: a dot on the line, red past the limit, with its amount up and to the left, ending at `x`. */
export function SpentDot({
  at,
  cents,
  x,
  over,
}: {
  at: Point
  cents: number
  x: number
  over: boolean
}) {
  return (
    <g aria-hidden="true">
      <circle cx={at.x} cy={at.y} r="5" className={over ? 'chart-dot problem' : 'chart-dot'} />
      <text x={x} y={at.y - 12} textAnchor="end" className="chart-value ink halo">
        <Money as="tspan" cents={cents} />
      </text>
    </g>
  )
}

/** The guide and dot for the day under the pointer. */
export function HoverMark({ at, top, bottom }: { at: Point; top: number; bottom: number }) {
  return (
    <>
      <Guide x={at.x} top={top} bottom={bottom} />
      <circle cx={at.x} cy={at.y} r="4" className="chart-dot" />
    </>
  )
}
