// The years ahead: what the owner has now, growing, and on top of it the money
// their plan frees up once the cards and goals are done. The mark on the line
// is the age they stop working, and it can be dragged to any other.

import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { WIDE } from '../Page'
import { areaPath, linePath, place, REACH, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { About } from '../About'
import type { StopYear } from '../../../../server/src/domain/retirement/stopping'

const TOP = 34
const LABELS = 34
const HEIGHT = { wide: 330, narrow: 260 }

export interface AgeMark {
  atAge: number
  least: number
  most: number
  onAge: (age: number) => void
}

export function AheadOfYou({
  years,
  mark,
  age,
  onLook,
}: {
  /** Every year drawn, past the age tried too: what working on would add. */
  years: StopYear[]
  mark: AgeMark
  /** The age looked at; null while the owner looks elsewhere. */
  age: number | null
  onLook: (age: number) => void
}) {
  const from = years[0]!.age
  const to = years.at(-1)!.age
  const height = useMediaQuery(WIDE) ? HEIGHT.wide : HEIGHT.narrow
  const shown = age ?? mark.atAge
  return (
    <Scrubber
      label="Your savings, year by year"
      valueText={`Age ${shown}`}
      value={shown - from}
      most={to - from}
      height={height}
      valueAt={(x, width) => Math.round(place(x, 0, width, 0, to - from))}
      onChange={(year) => onLook(from + year)}
    >
      {(width) => <Growth years={years} mark={mark} age={age} width={width} height={height} />}
    </Scrubber>
  )
}

function Growth({
  years,
  mark,
  age,
  width,
  height,
}: {
  years: StopYear[]
  mark: AgeMark
  age: number | null
  width: number
  height: number
}) {
  const from = years[0]!.age
  const to = years.at(-1)!.age
  const base = height - LABELS
  const until = years.slice(0, mark.atAge - from + 1)
  const x = (one: number) => place(one, from, to, 0, width)
  // Tall enough for the high case at the age tried.
  const most = Math.max(1, until.at(-1)!.high)
  const y = (cents: number) => base - (cents / most) * (base - TOP)
  const line = (points: StopYear[], of: (year: StopYear) => number) =>
    points.map((year): [number, number] => [x(year.age), y(of(year))])
  const middle = line(until, (year) => year.mid)
  const alone = line(until, (year) => year.alone)
  // Working on past that age, as far as the picture has room for it.
  const onward = line(years.slice(until.length - 1), (year) => year.mid).filter(([, at]) => at >= 0)
  const [endX, endY] = middle.at(-1)!
  const end = until.at(-1)!
  return (
    <>
      <g className="hz-had">
        <path
          className="hz-fill"
          d={areaPath(alone, [
            [0, base],
            [endX, base],
          ])}
        />
      </g>
      <g className="hz-save">
        <path className="hz-fill" d={areaPath(middle, alone)} />
      </g>
      <path className="hz-bound" d={linePath(line(until, (year) => year.high))} />
      <path className="hz-bound" d={linePath(line(until, (year) => year.low))} />
      <path className="hz-bound hz-onward" d={linePath(onward)} />
      <line x1={0} x2={width} y1={base} y2={base} className="hz-baseline" />
      {age !== null && <line x1={x(age)} x2={x(age)} y1={TOP} y2={base} className="hz-cursor" />}
      <circle cx={endX} cy={endY} r={5} className="hz-due" />
      <text x={endX - 12} y={endY - 10} textAnchor="end" className="hz-clear hz-strong hz-large">
        <About as="tspan" cents={end.mid} />
      </text>
      <text x={0} y={height - 8} className="hz-quiet">
        Now, {from}
      </text>
      <Mark
        mark={mark}
        x={endX}
        y={base}
        height={height}
        width={width}
        yearsAPixel={(to - from) / width}
      />
    </>
  )
}

/** The age work stops, on the line, to drag or move with the arrow keys. */
function Mark({
  mark: { atAge, least, most, onAge },
  x,
  y,
  width,
  height,
  yearsAPixel,
}: {
  mark: AgeMark
  x: number
  y: number
  width: number
  height: number
  yearsAPixel: number
}) {
  const grabbed = useRef<{ x: number; age: number } | null>(null)
  const within = (age: number) => Math.min(most, Math.max(least, Math.round(age)))
  const label = `Stop at ${atAge}`
  const half = textWidth(label) / 2

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
    if (step === undefined) return
    event.preventDefault()
    onAge(within(atAge + step))
  }
  const onPointerDown = (event: PointerEvent<SVGGElement>) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    grabbed.current = { x: event.clientX, age: atAge }
  }
  const onPointerMove = (event: PointerEvent) => {
    if (!grabbed.current) return
    event.stopPropagation()
    onAge(within(grabbed.current.age + (event.clientX - grabbed.current.x) * yearsAPixel))
  }
  const release = () => {
    grabbed.current = null
  }
  return (
    <g
      className="hz-handle"
      role="slider"
      tabIndex={0}
      aria-label="The age you stop working"
      aria-valuemin={least}
      aria-valuemax={most}
      aria-valuenow={atAge}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <circle cx={x} cy={y} r={REACH} className="hz-touch" />
      <circle cx={x} cy={y} r={11} className="hz-knob" />
      <path d={`M${x - 2.5} ${y - 4}l-4 4l4 4M${x + 2.5} ${y - 4}l4 4l-4 4`} />
      <text
        x={Math.min(width - half, x)}
        y={height - 4}
        textAnchor="middle"
        className="hz-clear hz-strong"
      >
        {label}
      </text>
    </g>
  )
}
