// What stopping at each age would pay every month, against what the owner
// lives on. Where the two meet is the age work becomes a choice: a dot for
// strong, middle and slow markets. Moving along it tries another age.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import type { StopYear } from '../../../../server/src/domain/retirement/stopping'
import { Legend } from '../Legend'
import { AgeNames } from '../picture/AgeNames'
import { areaPath, linePath, place, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { paysAt, type Stopping } from './stop'

const HEIGHT = { wide: 330, narrow: 260 }
const TOP = 26
const LABELS = 34
/** Room over the line lived on, so where it is passed shows. */
const HEADROOM = 1.25
/** Two dots' ages nearer than this would touch. */
const APART = 8

/** What each color in it is. */
export const CrossingKey = ({ hasPension }: { hasPension: boolean }) => (
  <Legend
    entries={[
      ['save', 'From savings each month'],
      ...(hasPension ? ([['everyday', 'From your pension']] as const) : []),
    ]}
  />
)

export function Crossing({
  stopping,
  to,
  atAge,
  wide,
  onAge,
}: {
  stopping: Stopping
  /** The oldest age drawn. */
  to: number
  atAge: number
  wide: boolean
  onAge: (age: number) => void
}) {
  const from = stopping.years[0]!.age
  const height = wide ? HEIGHT.wide : HEIGHT.narrow
  return (
    <Scrubber
      label="The age you stop working"
      valueText={`Stop at ${atAge}`}
      value={atAge - from}
      most={to - from}
      height={height}
      valueAt={(x, width) => Math.round(place(x, 0, width, 0, to - from))}
      onChange={(year) => onAge(from + year)}
    >
      {(width) => <Pays stopping={stopping} to={to} atAge={atAge} width={width} height={height} />}
    </Scrubber>
  )
}

function Pays({
  stopping: { years, needMonthlyCents, ages },
  to,
  atAge,
  width,
  height,
}: {
  stopping: Stopping
  to: number
  atAge: number
  width: number
  height: number
}) {
  const from = years[0]!.age
  const drawn = years.filter((year) => year.age <= to)
  const picked = years.find((year) => year.age === atAge)!
  const base = height - LABELS
  const most = Math.max(1, (needMonthlyCents ?? 0) * HEADROOM, ...drawn.map(paysAt))
  const x = (age: number) => place(age, from, to, 0, width)
  const y = (cents: number) => base - (cents / most) * (base - TOP)
  const line = (of: (year: StopYear) => number) =>
    drawn.map((year): [number, number] => [x(year.age), y(of(year))])
  const total = line(paysAt)
  const pension = line(({ pays }) => pays.pension.mid)
  // Strong markets soon pay more than there is room for, and leave the picture there.
  const edge = (one: 'low' | 'high') =>
    line(({ pays }) => pays.savings[one] + pays.pension[one]).filter(([, at]) => at >= 0)
  const floor: [number, number][] = [
    [0, base],
    [width, base],
  ]
  return (
    <>
      <g className="hz-everyday">
        <path className="hz-fill" d={areaPath(pension, floor)} />
      </g>
      <g className="hz-save">
        <path className="hz-fill" d={areaPath(total, pension)} />
      </g>
      <path className="hz-bound" d={linePath(edge('high'))} />
      <path className="hz-bound" d={linePath(edge('low'))} />
      <line x1={0} x2={width} y1={base} y2={base} className="hz-baseline" />
      <line x1={x(atAge)} x2={x(atAge)} y1={TOP - 10} y2={base} className="hz-cursor" />
      {needMonthlyCents !== null && (
        <Need
          cents={needMonthlyCents}
          y={y(needMonthlyCents)}
          width={width}
          x={x}
          ages={ages}
          to={to}
        />
      )}
      {/* The age it is first covered has a dot of its own, on the line lived on. */}
      {atAge !== ages.mid && (
        <circle cx={x(atAge)} cy={y(paysAt(picked))} r={5} className="hz-due" />
      )}
      <AgeNames
        names={[
          { text: `Stop at ${atAge}`, at: x(atAge), strong: true },
          { text: `Now, ${from}`, at: 0 },
          { text: String(to), at: width },
        ]}
        width={width}
        y={height - 8}
      />
    </>
  )
}

/** The line lived on, named at its start, with the age each case passes it. */
function Need({
  cents,
  y,
  width,
  x,
  ages,
  to,
}: {
  cents: number
  y: number
  width: number
  x: (age: number) => number
  ages: Stopping['ages']
  to: number
}) {
  const { money } = useApp()
  const passed = [ages.high, ages.mid, ages.low].filter((age) => age !== null && age <= to)
  const dots = [...new Set(passed)].map((age) => ({ age: age!, at: x(age!) }))
  const middle = dots.find(({ age }) => age === ages.mid)
  const half = textWidth('00') / 2
  // The middle age is always named; the others where they stand clear of it.
  const named = (at: number) =>
    !middle || at === middle.at || Math.abs(at - middle.at) >= 2 * half + APART
  const nameEnds = textWidth(`You live on ${money(cents)}`) + half + APART
  return (
    <>
      <line x1={0} x2={width} y1={y} y2={y} className="hz-average-line" />
      {dots.every(({ at }) => at > nameEnds) && (
        <text x={0} y={y - 10} className="hz-clear">
          You live on <Money as="tspan" cents={cents} />
        </text>
      )}
      {dots.map(({ age, at }) => (
        <g key={age}>
          <circle cx={at} cy={y} r={age === ages.mid ? 6 : 4} className="hz-due" />
          {named(at) && (
            <text
              x={Math.min(width - half, Math.max(half, at))}
              y={y - 12}
              textAnchor="middle"
              className={`hz-clear hz-strong${age === ages.mid ? ' hz-large' : ''}`}
            >
              {age}
            </text>
          )}
        </g>
      ))}
    </>
  )
}
