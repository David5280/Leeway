// The drawing on Debts: what is owed as layers, one for each debt, falling to
// nothing month by month. The brightest is the one gone first. A pace other
// than the plan's draws the plan's own line over it, to compare. Where a loan
// paid as a bill ends, the fall turns steeper, and says why. Moving along it
// picks a month.

import type { Horizon } from '../outcome'
import { Money } from '../../components/design/Money'
import { useDoneDate } from '../../lib/useDoneDate'
import { areaPath, LINE_GAP, linePath, place, shortened, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { joiningOf, layersOf, owedAfter, type DebtLayer, type DebtsAhead } from './payoff'
import { shadeOf } from './shade'

const HEIGHT = { wide: 360, narrow: 260 }
/** Room over the first month for what is owed now, and under the line for the years. */
const ABOVE = 34
const BELOW = 26
/** A layer names itself once it is this tall at the start. */
const NAME_HEIGHT = 24
/** How much of the drawing's width a layer's name may take. */
const NAME_SHARE = 0.5

export function FallingDebts({
  horizon,
  planned,
  now,
  moreCents,
  span,
  month,
  wide,
  onMonth,
}: {
  horizon: Horizon
  planned: DebtsAhead
  now: DebtsAhead
  moreCents: number
  /** The months drawn. */
  span: number
  month: number
  wide: boolean
  onMonth: (month: number) => void
}) {
  const { today } = horizon
  const doneDate = useDoneDate(today)
  const height = wide ? HEIGHT.wide : HEIGHT.narrow
  const baseline = height - BELOW
  const most = Math.max(1, owedAfter(now, 0), ...plannedPath(planned, span), ...path(now, span))
  const y = (cents: number) => baseline - (cents / most) * (baseline - ABOVE)
  const layers = layersOf(now, span)
  const joining = joiningOf(horizon, now).filter(({ inMonths }) => inMonths < span)
  return (
    <Scrubber
      label="The month to look at"
      valueText={month === 0 ? 'Today' : doneDate(month)}
      value={month}
      most={span}
      height={height}
      valueAt={(across, width) => Math.round(place(across, 0, width, 0, span))}
      onChange={onMonth}
    >
      {(width) => {
        const x = (at: number) => place(at, 0, span, 0, width)
        return (
          <>
            {layers.map((layer) => (
              <Layer key={layer.id} layer={layer} x={x} y={y} />
            ))}
            {moreCents !== 0 && (
              <path
                className="hz-plan-line"
                d={linePath(
                  plannedPath(planned, span).map((cents, at): [number, number] => [
                    x(at),
                    y(cents),
                  ]),
                )}
              />
            )}
            {layers.map((layer) => (
              <LayerName key={layer.id} layer={layer} y={y} width={width} />
            ))}
            {joining.map(({ name, monthlyCents, inMonths }, index) => (
              <Joins
                key={name}
                monthlyCents={monthlyCents}
                named={index === 0 || x(inMonths) - x(joining[index - 1]!.inMonths) >= JOINS_WIDTH}
                at={[x(inMonths), y(owedAfter(now, inMonths))]}
                width={width}
              />
            ))}
            {month > 0 && (
              <line
                x1={x(month)}
                x2={x(month)}
                y1={ABOVE - 14}
                y2={baseline}
                className="hz-cursor"
              />
            )}
            <line x1={0} x2={width} y1={baseline} y2={baseline} className="hz-baseline" />
            <text x={0} y={LINE_GAP - 4} className="hz-strong">
              <Money as="tspan" cents={owedAfter(now, 0)} /> owed now
            </text>
            {yearsAlong(today, span, width).map(({ year, at }) => (
              <g key={year}>
                <line x1={x(at)} x2={x(at)} y1={baseline} y2={baseline + 6} className="hz-payday" />
                <text x={x(at) + 5} y={height - 7}>
                  {year}
                </text>
              </g>
            ))}
          </>
        )
      }}
    </Scrubber>
  )
}

const path = (pace: DebtsAhead, span: number): number[] =>
  Array.from({ length: span + 1 }, (_, month) => owedAfter(pace, month))

/** The plan's own line, which stops where it reaches nothing. */
const plannedPath = (planned: DebtsAhead, span: number): number[] =>
  path(planned, Math.min(span, planned.months ?? span))

function Layer({
  layer: { place: at, edge },
  x,
  y,
}: {
  layer: DebtLayer
  x: (month: number) => number
  y: (cents: number) => number
}) {
  const along = (side: 'bottom' | 'top') =>
    edge.map((point): [number, number] => [x(point.month), y(point[side])])
  return (
    <path
      className="hz-falling"
      style={{ opacity: shadeOf(at) }}
      d={areaPath(along('top'), along('bottom'))}
    />
  )
}

/** A debt's name inside its layer, where it is tall enough to hold it. */
function LayerName({
  layer: { name, edge },
  y,
  width,
}: {
  layer: DebtLayer
  y: (cents: number) => number
  width: number
}) {
  const { bottom, top } = edge[0]!
  if (y(bottom) - y(top) < NAME_HEIGHT) return null
  return (
    <text x={10} y={(y(bottom) + y(top)) / 2 + 5} className="hz-clear hz-strong">
      {shortened(name, width * NAME_SHARE)}
    </text>
  )
}

/** The room "+$1,000 a month" takes. */
const JOINS_WIDTH = 116

/** Where a loan ends and its payment joins in: the turn in the fall, with what it adds. */
function Joins({
  monthlyCents,
  named,
  at: [x, y],
  width,
}: {
  monthlyCents: number
  /** Whether there is room to say it, beside the one before. */
  named: boolean
  at: [x: number, y: number]
  width: number
}) {
  // The text sits over the falling edge, so it goes on the lower side unless it would run out.
  const fits = x + JOINS_WIDTH <= width
  return (
    <g>
      <circle cx={x} cy={y} r={4} className="hz-due" />
      {named && (
        <text x={fits ? x + 8 : x - 8} y={y - 10} textAnchor={fits ? 'start' : 'end'}>
          +<Money as="tspan" cents={monthlyCents} /> a month
        </text>
      )}
    </g>
  )
}

const MONTHS_A_YEAR = 12

/** Each January drawn that has room for its year, by how many months away it is. */
function yearsAlong(today: string, span: number, width: number): { year: number; at: number }[] {
  const [year, month] = today.split('-').map(Number) as [number, number]
  const first = MONTHS_A_YEAR + 1 - month
  const years = Array.from(
    { length: Math.max(0, Math.floor((span - first) / MONTHS_A_YEAR) + 1) },
    (_, index) => ({ year: year + 1 + index, at: first + index * MONTHS_A_YEAR }),
  )
  const room = textWidth('2000') + 10
  const every = Math.max(1, Math.ceil(room / ((MONTHS_A_YEAR / span) * width)))
  return years.filter(
    ({ at }, index) => index % every === 0 && width - place(at, 0, span, 0, width) >= room,
  )
}
