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
import {
  DATE_GAP,
  goalMarks,
  monthsShown,
  NAME_GAP,
  orderDroppedAt,
  placedMarks,
  type GoalMark,
  type PlacedMark,
} from './goalMarks'
import { usualOwed } from './pace'
import { areaPath, LINE_GAP, linePath, place, REACH, textWidth, type MoneyScale } from './scale'

/** A marker is as tall as a finger's reach, and so is the lane it stands in. */
const LANE_HEIGHT = 2 * REACH
/** The lowest marker's height above the line. */
const LOWEST = REACH + 4

export type OnOrder = (order: string[]) => void

/** The dashed line's name, and how far from its end it stands. */
const USUAL_NAME = 'Usual pace'
const USUAL_GAP = 6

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
  month,
  onOrder,
}: {
  horizon: Horizon
  outcome: Outcome
  scale: MoneyScale
  width: number
  /** The month looked at; null while the owner looks elsewhere. */
  month: number | null
  onOrder: OnOrder
}) {
  const doneDate = useDoneDate(horizon.today)
  const marks = goalMarks(horizon, outcome)
  const shown = monthsShown(marks)
  const x = (value: number) => place(value, 0, shown, 0, width)
  const lanes = Math.floor((scale.baseline - LOWEST - REACH) / LANE_HEIGHT) + 1
  const placed = placedMarks(marks, { x: (at) => x(at ?? shown), width, lanes }, doneDate)
  const heightOf = (mark: PlacedMark) => scale.baseline - LOWEST - mark.lane * LANE_HEIGHT
  const { now } = outcome.ahead!
  const usual = usualOwed(outcome.ahead!)
  const within = (values: number[]) =>
    values.slice(0, Math.floor(shown) + 1).map((cents, at) => ({ at, cents }))
  const saved = within(now.savedByMonth)
  // What is saved has a scale of its own when a goal is far larger than a paycheck.
  const room = scale.baseline - 40
  const most = Math.max(1, ...saved.map((point) => point.cents))
  const up = Math.min(scale.held, room / most)
  const savedEdge = saved.map(({ at, cents }): [number, number] => [
    x(at),
    scale.baseline - cents * up,
  ])
  const owedOf = (byMonth: number[]) =>
    within(byMonth).map(({ at, cents }): [number, number] => [
      x(at),
      scale.baseline + cents * scale.owed,
    ])
  const owedEdge = owedOf(now.owedByMonth)
  const flat = (edge: [number, number][]) =>
    edge.map(([at]): [number, number] => [at, scale.baseline])
  return (
    <>
      <g className="hz-owe">
        <path className="hz-debt" d={areaPath(owedEdge, flat(owedEdge))} />
        <path className="hz-debt-edge" d={linePath(owedEdge)} />
        {usual && <UsualLine edge={owedOf(usual)} width={width} />}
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
          y1={scale.baseline - LOWEST - (lanes - 1) * LANE_HEIGHT}
          y2={scale.height - 6}
          className="hz-cursor"
        />
      )}
      {placed.map((mark) => (
        <line
          key={mark.id}
          x1={mark.x}
          x2={mark.x}
          y1={heightOf(mark)}
          y2={scale.baseline}
          className={`hz-stem ${toneOf(mark)}`}
        />
      ))}
      {placed.map((mark) => (
        <Marker
          key={mark.id}
          mark={mark}
          marks={marks}
          order={outcome.ahead!.order}
          y={heightOf(mark)}
          monthsAPixel={shown / width}
          onOrder={onOrder}
        />
      ))}
    </>
  )
}

/** The debt at the pace the owner really spends, named where it ends, under the line where nothing else is. */
function UsualLine({ edge, width }: { edge: [number, number][]; width: number }) {
  const [endX] = edge.at(-1)!
  const fits = endX + USUAL_GAP + textWidth(USUAL_NAME) <= width
  // Still owing at the edge, the name goes under the lowest the line runs over it.
  const under = fits ? endX : width - textWidth(USUAL_NAME)
  const [, y] = edge.findLast(([x]) => x <= under)!
  return (
    <>
      <path className="hz-usual-line" d={linePath(edge)} />
      <text
        x={fits ? endX + USUAL_GAP : width}
        y={y + LINE_GAP}
        textAnchor={fits ? 'start' : 'end'}
        className="hz-clear"
      >
        {USUAL_NAME}
      </text>
    </>
  )
}

/** The color a marker's entry has: what is owed, or what is saved. */
const toneOf = (mark: GoalMark) => (mark.id === CARDS ? 'hz-owe' : 'hz-goal')

function Marker({
  mark,
  marks,
  order,
  y,
  monthsAPixel,
  onOrder,
}: {
  mark: PlacedMark
  marks: GoalMark[]
  order: string[]
  y: number
  monthsAPixel: number
  onOrder: OnOrder
}) {
  const { x, date, left, from, to } = mark
  const grabbed = useRef<{ x: number; month: number; marks: GoalMark[] } | null>(null)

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
  return (
    <g
      className={`hz-mark ${toneOf(mark)}`}
      role="button"
      tabIndex={0}
      aria-label={`${mark.name}, ${date}. Arrow keys move it earlier or later in your list.`}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {/* Its whole length can be taken hold of, name and all. */}
      <rect x={from} y={y - REACH} width={to - from} height={2 * REACH} className="hz-touch" />
      <circle cx={x} cy={y} r={8} />
      <text
        x={left ? x - NAME_GAP : x + NAME_GAP}
        y={y + 5}
        textAnchor={left ? 'end' : 'start'}
        className="hz-clear"
      >
        <tspan className="hz-strong">{mark.shown}</tspan>
        <tspan dx={DATE_GAP}>{date}</tspan>
      </text>
    </g>
  )
}
