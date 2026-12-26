// The way to today as two lines on one scale: what the owner is worth above,
// what they owe below, so a debt that grows is seen to pull their worth down.
// Moving along it picks a day.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear, shortDate } from '../../lib/format'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { WIDE } from '../Page'
import { areaPath, linePath, place, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { behindScale, pointOn, type Behind } from './behind'

/** Room above the upper line for its words, between the two lines, and for the dates. */
const TOP = 30
const BETWEEN = 58
const DATES = 28
const HEIGHT = { wide: 330, narrow: 270 }

export function BehindYou({
  behind,
  day,
  onDay,
}: {
  behind: Behind
  /** The day looked at, counted from the first; null while the owner looks elsewhere. */
  day: number | null
  onDay: (day: number) => void
}) {
  const { settings } = useApp()
  const { points, days } = behind
  const last = days.at(-1)!
  const height = useMediaQuery(WIDE) ? HEIGHT.wide : HEIGHT.narrow
  const at = points[day === null ? points.length - 1 : pointOn(behind, day)]!
  return (
    <Scrubber
      label="Net worth, day by day"
      valueText={shortDate(at.date, settings.locale)}
      value={day ?? last}
      most={last}
      height={height}
      valueAt={(x, width) => Math.round(place(x, 0, width, 0, last))}
      onChange={onDay}
    >
      {(width) => <Lines behind={behind} day={day} width={width} height={height} />}
    </Scrubber>
  )
}

function Lines({
  behind,
  day,
  width,
  height,
}: {
  behind: Behind
  day: number | null
  width: number
  height: number
}) {
  const { settings } = useApp()
  const { points, days, estimatedBefore } = behind
  const { worth, owed, perCent } = behindScale(points, height - TOP - BETWEEN - DATES)
  const x = (one: number) => place(one, 0, days.at(-1)!, 0, width)
  const worthY = (cents: number) => TOP + (worth.most - cents) * perCent
  const base = height - DATES
  const owedY = (cents: number) => base - (cents - owed.least) * perCent
  const worthLine = points.map((point, i): [number, number] => [
    x(days[i]!),
    worthY(point.netWorthCents),
  ])
  const owedLine = points.map((point, i): [number, number] => [
    x(days[i]!),
    owedY(point.liabilitiesCents),
  ])
  // Where what the bank showed takes over from the estimate.
  const known = estimatedBefore
    ? Math.max(
        0,
        points.findIndex((point) => point.date >= estimatedBefore),
      )
    : 0
  const looked = day === null ? null : pointOn(behind, day)
  return (
    <>
      <g className="hz-owe">
        <path
          className="hz-debt"
          d={areaPath(owedLine, [
            [0, base],
            [width, base],
          ])}
        />
        <path className="hz-debt-edge" d={linePath(owedLine)} />
      </g>
      <g className="hz-save">
        <path className="hz-saved-edge hz-estimate" d={linePath(worthLine.slice(0, known + 1))} />
        <path className="hz-saved-edge" d={linePath(worthLine.slice(known))} />
      </g>
      <Peak x={x} y={worthY} width={width} behind={behind} />
      <text x={0} y={owedY(owed.most) - 10} className="hz-clear">
        Owed, at most <Money as="tspan" className="hz-strong" cents={owed.most} />
      </text>
      <line x1={0} x2={width} y1={base} y2={base} className="hz-baseline" />
      <text x={0} y={height - 6} className="hz-quiet">
        {monthYear(points[0]!.date, settings.locale)}
      </text>
      <text x={width} y={height - 6} textAnchor="end" className="hz-quiet">
        Today
      </text>
      {looked !== null && (
        <line
          x1={worthLine[looked]![0]}
          x2={worthLine[looked]![0]}
          y1={TOP}
          y2={base}
          className="hz-cursor"
        />
      )}
      {looked !== null && (
        <circle cx={worthLine[looked]![0]} cy={worthLine[looked]![1]} r={6} className="hz-due" />
      )}
    </>
  )
}

/** The highest and the lowest the owner has been worth, each named at its place. */
function Peak({
  behind: { points, days },
  x,
  y,
  width,
}: {
  behind: Behind
  x: (day: number) => number
  y: (cents: number) => number
  width: number
}) {
  const cents = points.map((point) => point.netWorthCents)
  const ends = [
    { name: 'Most', cents: Math.max(...cents), rise: -12 },
    { name: 'Least', cents: Math.min(...cents), rise: 24 },
  ]
  return (
    <>
      {ends.map((end) => {
        const place = x(days[cents.indexOf(end.cents)]!)
        const half = textWidth('Least $000,000') / 2
        const middle = Math.min(width - half, Math.max(half, place))
        return (
          <g key={end.name}>
            <circle
              cx={Math.min(width - 5, Math.max(5, place))}
              cy={y(end.cents)}
              r={4.5}
              className="hz-due"
            />
            <text x={middle} y={y(end.cents) + end.rise} textAnchor="middle" className="hz-clear">
              {end.name} <Money as="tspan" className="hz-strong" cents={end.cents} />
            </text>
          </g>
        )
      })}
    </>
  )
}
