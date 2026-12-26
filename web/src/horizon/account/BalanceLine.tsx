// An account's balance on every day of the past year. It holds level until
// money moves, then steps, so a paycheck and a bill each show as what they
// are. A dashed level marks what matters for its kind: the least a checking
// account held lately, a card's limit for a kind credit score, or a goal.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { longDate, monthYear } from '../../lib/format'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { WIDE } from '../Page'
import { areaPath, linePath, place, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { pointOn } from '../wealth/behind'
import type { Balances } from './balances'

const HEIGHT = { wide: 300, narrow: 230 }
const TOP = 34
const DATES = 28

/** A level drawn across the line, with its name. */
export interface Level {
  cents: number
  name: string
  /** The day it is drawn from; the start for all of it. */
  fromDay: number
}

export function BalanceLine({
  balances,
  owed,
  level,
  day,
  onDay,
}: {
  balances: Balances
  owed: boolean
  level: Level | null
  /** The day looked at, counted from the first; null for today. */
  day: number | null
  onDay: (day: number) => void
}) {
  const { locale } = useApp().settings
  const last = balances.days.at(-1)!
  const height = useMediaQuery(WIDE) ? HEIGHT.wide : HEIGHT.narrow
  const at = balances.points[pointOn(balances, day ?? last)]!
  return (
    <Scrubber
      label="The balance, day by day"
      valueText={longDate(at.date, locale)}
      value={day ?? last}
      most={last}
      height={height}
      valueAt={(x, width) => Math.round(place(x, 0, width, 0, last))}
      onChange={onDay}
    >
      {(width) => <Steps {...{ balances, owed, level, day, width, height }} />}
    </Scrubber>
  )
}

/** The line as steps: level until the day the balance changed. */
function stepsOf(points: [x: number, y: number][]): [number, number][] {
  return points.flatMap(([x, y], i): [number, number][] =>
    i === 0
      ? [[x, y]]
      : [
          [x, points[i - 1]![1]],
          [x, y],
        ],
  )
}

function Steps({
  balances,
  owed,
  level,
  day,
  width,
  height,
}: {
  balances: Balances
  owed: boolean
  level: Level | null
  day: number | null
  width: number
  height: number
}) {
  const { locale } = useApp().settings
  const { points, days, estimatedBefore } = balances
  const cents = points.map((point) => point.balanceCents)
  // From nothing up, or from the lowest it went when that is below nothing.
  const least = Math.min(0, ...cents)
  const most = Math.max(least + 1, level?.cents ?? 0, ...cents)
  const base = height - DATES
  const x = (one: number) => place(one, 0, days.at(-1)!, 0, width)
  const y = (one: number) => place(one, least, most, base, TOP)
  const line = points.map((point, i): [number, number] => [x(days[i]!), y(point.balanceCents)])
  // Where what the bank showed takes over from the estimate.
  const known = estimatedBefore
    ? Math.max(
        0,
        points.findIndex((point) => point.date >= estimatedBefore),
      )
    : 0
  const looked = day === null ? null : { x: x(day), y: line[pointOn(balances, day)]![1] }
  return (
    <>
      <g className={owed ? 'hz-owe' : 'hz-save'}>
        <path
          className="hz-debt"
          d={areaPath(stepsOf(line), [
            [0, y(0)],
            [width, y(0)],
          ])}
        />
        <path
          className="hz-saved-edge hz-estimate"
          d={linePath(stepsOf(line.slice(0, known + 1)))}
        />
        <path className="hz-saved-edge" d={linePath(stepsOf(line.slice(known)))} />
      </g>
      <line x1={0} x2={width} y1={y(0)} y2={y(0)} className="hz-baseline" />
      {level && (
        <LevelLine level={level} from={x(level.fromDay)} y={y(level.cents)} width={width} />
      )}
      <text x={0} y={height - 6} className="hz-quiet">
        {monthYear(points[0]!.date, locale)}
      </text>
      <text x={width} y={height - 6} textAnchor="end" className="hz-quiet">
        Today
      </text>
      {looked && (
        <>
          <line x1={looked.x} x2={looked.x} y1={TOP - 10} y2={base} className="hz-cursor" />
          <circle cx={looked.x} cy={looked.y} r={6} className="hz-due" />
        </>
      )}
    </>
  )
}

function LevelLine({
  level: { cents, name },
  from,
  y,
  width,
}: {
  level: Level
  from: number
  y: number
  width: number
}) {
  const { money } = useApp()
  // Named at its start, or as far right as the name still fits.
  const nameAt = Math.min(from, width - textWidth(`${name} ${money(cents)}`))
  return (
    <>
      <line x1={from} x2={width} y1={y} y2={y} className="hz-average-line" />
      <text x={Math.max(0, nameAt)} y={y - 8} className="hz-clear">
        {name} <Money as="tspan" className="hz-strong" cents={cents} />
      </text>
    </>
  )
}
