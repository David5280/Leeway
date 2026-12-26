// The savings over a whole life for the age tried: they grow until work
// stops, then pay for living from there. The edges are strong and slow
// markets, with a mark where slow ones, or even middling ones, would run out.

import type { BandPoint } from '../../../../server/src/domain/retirement/projection'
import { LAST_AGE } from '../../../../server/src/domain/retirement/stopping'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { useWidth } from '../../lib/useWidth'
import { About } from '../About'
import { WIDE } from '../Page'
import { AgeNames } from '../picture/AgeNames'
import { areaPath, linePath, place } from '../picture/scale'
import type { WholeWay as Way } from './stop'

const HEIGHT = { wide: 330, narrow: 240 }
const TOP = 30
const LABELS = 34
/** Room over the middle case for how much more strong markets would leave. */
const HEADROOM = 1.3

export function WholeWay({
  way,
  describedBy,
}: {
  way: Way
  /** The element whose words say what the drawing shows. */
  describedBy: string
}) {
  const [measure, width] = useWidth<HTMLDivElement>(360)
  const height = useMediaQuery(WIDE) ? HEIGHT.wide : HEIGHT.narrow
  return (
    <div ref={measure} className="hz-scrub">
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={describedBy}
      >
        <Mountain way={way} width={width} height={height} />
      </svg>
    </div>
  )
}

function Mountain({ way, width, height }: { way: Way; width: number; height: number }) {
  const { stop, until, after, gone } = way
  const from = until[0]!.age
  const base = height - LABELS
  const whole = [...until, ...after.slice(1)]
  const most = Math.max(1, ...whole.map(({ mid }) => mid)) * HEADROOM
  const x = (age: number) => place(age, from, LAST_AGE, 0, width)
  const y = (cents: number) => base - (cents / most) * (base - TOP)
  const line = (points: BandPoint[], one: 'low' | 'mid' | 'high') =>
    points.map((point): [number, number] => [x(point.age), y(point[one])])
  const under = (points: BandPoint[]) =>
    areaPath(line(points, 'mid'), [
      [x(points[0]!.age), base],
      [x(points.at(-1)!.age), base],
    ])
  const strong = line(whole, 'high')
  const leaves = strong.findIndex(([, at]) => at < 0)
  const at = x(stop.age)
  return (
    <>
      <g className="hz-save">
        <path className="hz-fill" d={under(until)} />
      </g>
      <g className="hz-had">
        <path className="hz-fill" d={under(after)} />
      </g>
      <path className="hz-bound" d={linePath(leaves < 0 ? strong : strong.slice(0, leaves))} />
      <path className="hz-bound" d={linePath(line(whole, 'low'))} />
      <line x1={0} x2={width} y1={base} y2={base} className="hz-baseline" />
      <line x1={at} x2={at} y1={y(stop.mid)} y2={base} className="hz-cursor" />
      <circle cx={at} cy={y(stop.mid)} r={5} className="hz-due" />
      <Peak x={at} y={y(stop.mid) - 12} width={width} cents={stop.mid} />
      {[...new Set([gone.low, gone.mid])].map(
        (age) =>
          age !== null && <circle key={age} cx={x(age)} cy={base} r={6} className="hz-gone" />,
      )}
      <AgeNames
        names={[
          { text: `Stop at ${stop.age}`, at, strong: true },
          ...(gone.low === null ? [] : [{ text: `Gone by ${gone.low}`, at: x(gone.low) }]),
          { text: String(LAST_AGE), at: width },
          { text: `Now, ${from}`, at: 0 },
        ]}
        width={width}
        y={height - 8}
      />
    </>
  )
}

/** About what is saved when work stops, over the peak and inside the drawing. */
function Peak({ x, y, width, cents }: { x: number; y: number; width: number; cents: number }) {
  const half = 42
  return (
    <text
      x={Math.min(width - half, Math.max(half, x))}
      y={y}
      textAnchor="middle"
      className="hz-clear hz-strong"
    >
      <About as="tspan" cents={cents} />
    </text>
  )
}
