// The second part of the picture: the months until the cards are paid off and
// every goal is met. What is owed runs down to the line, then what is saved
// climbs from it, on the scale of the six weeks before. Each goal is a marker
// that can be dragged earlier or later, which changes the owner's order, and
// every date moves with it.

import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { payoffMonth } from '../../../../server/src/domain/payoff'
import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { useApp } from '../../lib/app'
import { monthYear } from '../../lib/format'
import { movedTo, type Horizon, type Outcome } from '../outcome'
import { goalMarks, LANES, monthsShown, orderDroppedAt, type GoalMark } from './goalMarks'
import { areaPath, linePath, place, textWidth, type MoneyScale } from './scale'

const LANE_HEIGHT = { wide: 32, narrow: 26 }
/** The lowest marker's height above the line. */
const LOWEST = 26
/** Between a marker and its name, and between the name and its date. */
const NAME_GAP = 14
const DATE_GAP = 7

export type OnOrder = (order: string[]) => void

/** "Oct 2027", or that it never gets there at this pace. */
export function useDoneDate(today: string) {
  const { settings } = useApp()
  return (month: number | null) => {
    const date = payoffMonth(today, month)
    return date === null ? 'Not at this pace' : monthYear(date, settings.locale)
  }
}

export function GoalsAhead({
  horizon,
  outcome,
  scale,
  width,
  wide,
  month,
  onOrder,
}: {
  horizon: Horizon
  outcome: Outcome
  scale: MoneyScale
  width: number
  wide: boolean
  /** The month looked at; null while the owner looks elsewhere. */
  month: number | null
  onOrder: OnOrder
}) {
  const marks = goalMarks(horizon, outcome)
  const shown = monthsShown(marks)
  const x = (value: number) => place(value, 0, shown, 0, width)
  const { now } = outcome.ahead!
  const within = (values: number[]) =>
    values.slice(0, Math.floor(shown) + 1).map((cents, at) => ({ at, cents }))
  const owed = within(now.owedByMonth)
  const saved = within(now.savedByMonth)
  // What is saved has a scale of its own when a goal is far larger than a paycheck.
  const room = scale.baseline - 40
  const most = Math.max(1, ...saved.map((point) => point.cents))
  const up = Math.min(scale.held, room / most)
  const savedEdge = saved.map(({ at, cents }): [number, number] => [
    x(at),
    scale.baseline - cents * up,
  ])
  const owedEdge = owed.map(({ at, cents }): [number, number] => [
    x(at),
    scale.baseline + cents * scale.owed,
  ])
  const flat = (edge: [number, number][]) =>
    edge.map(([at]): [number, number] => [at, scale.baseline])
  return (
    <>
      <g className="hz-owe">
        <path className="hz-debt" d={areaPath(owedEdge, flat(owedEdge))} />
        <path className="hz-debt-edge" d={linePath(owedEdge)} />
      </g>
      <g className="hz-save">
        <path className="hz-saved" d={areaPath(savedEdge, flat(savedEdge))} />
        <path className="hz-saved-edge" d={linePath(savedEdge)} />
      </g>
      <line x1={0} x2={width} y1={scale.baseline} y2={scale.baseline} className="hz-baseline" />
      {month !== null && (
        <line
          x1={x(month)}
          x2={x(month)}
          y1={scale.baseline - LOWEST - LANES * LANE_HEIGHT.narrow}
          y2={scale.height - 6}
          className="hz-cursor"
        />
      )}
      {marks.map((mark) => (
        <Marker
          key={mark.id}
          mark={mark}
          marks={marks}
          order={outcome.ahead!.order}
          today={horizon.today}
          x={x(mark.month ?? shown)}
          y={scale.baseline - LOWEST - mark.lane * (wide ? LANE_HEIGHT.wide : LANE_HEIGHT.narrow)}
          baseline={scale.baseline}
          monthsAPixel={shown / width}
          pastMiddle={x(mark.month ?? shown) > width / 2}
          onOrder={onOrder}
        />
      ))}
    </>
  )
}

function Marker({
  mark,
  marks,
  order,
  today,
  x,
  y,
  baseline,
  monthsAPixel,
  pastMiddle,
  onOrder,
}: {
  mark: GoalMark
  marks: GoalMark[]
  order: string[]
  today: string
  x: number
  y: number
  baseline: number
  monthsAPixel: number
  /** Whether it stands in the right half, with more room on its left. */
  pastMiddle: boolean
  onOrder: OnOrder
}) {
  const doneDate = useDoneDate(today)
  const grabbed = useRef<{ x: number; month: number; marks: GoalMark[] } | null>(null)
  const date = doneDate(mark.month)

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
    if (step === undefined) return
    event.preventDefault()
    onOrder(movedTo(order, mark.id, order.indexOf(mark.id) + step))
  }
  const onPointerDown = (event: PointerEvent<SVGGElement>) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    // Judged by where the others stood when it was picked up, so the list never flickers.
    grabbed.current = { x: event.clientX, month: x * monthsAPixel, marks }
  }
  const onPointerMove = (event: PointerEvent) => {
    if (!grabbed.current) return
    event.stopPropagation()
    const { x: from, month, marks: then } = grabbed.current
    const at = month + (event.clientX - from) * monthsAPixel
    const next = orderDroppedAt(order, then, mark.id, at)
    if (next.join() !== order.join()) onOrder(next)
  }
  const release = () => {
    grabbed.current = null
  }
  // Left of its marker, where the line is lower, unless that would cut its name off.
  const left = pastMiddle || x >= NAME_GAP + textWidth(mark.name) + DATE_GAP + textWidth(date)
  return (
    <g
      className={mark.id === CARDS ? 'hz-mark hz-owe' : 'hz-mark hz-goal'}
      role="button"
      tabIndex={0}
      aria-label={`${mark.name}, ${date}. Arrow keys move it earlier or later in your list.`}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <line x1={x} x2={x} y1={y} y2={baseline} />
      <circle cx={x} cy={y} r={22} className="hz-touch" />
      <circle cx={x} cy={y} r={8} />
      <text
        x={left ? x - NAME_GAP : x + NAME_GAP}
        y={y + 5}
        textAnchor={left ? 'end' : 'start'}
        className="hz-clear"
      >
        <tspan className="hz-strong">{mark.name}</tspan>
        <tspan className="hz-quiet" dx={DATE_GAP}>
          {date}
        </tspan>
      </text>
    </g>
  )
}
