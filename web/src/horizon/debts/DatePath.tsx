// The drawing of a date that moves (DateMoves.tsx): each week along the
// bottom, and the month Leeway then expected the debts gone as its height, one
// line for the usual pace and one for the plan.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { useApp } from '../../lib/app'
import { monthYear, shortDate } from '../../lib/format'
import { useWidth } from '../../lib/useWidth'
import { monthsLater, type ForecastDay, type Pace } from '../lookBack'
import { place } from '../picture/scale'

const HEIGHT = 200
/** Room over the latest date for its name, and under the soonest for the days. */
const ABOVE = 28
const BELOW = 52
const EDGE = 6
/** A name's distance over its dot, and under it. */
const OVER = 12
const UNDER = 22
/** The least months the height spans, so a move of one month never looks like a leap. */
const LEAST_SPAN = 6

const PACES = [
  { pace: 'usual', tone: 'owe', called: 'at your usual pace' },
  { pace: 'plan', tone: 'save', called: 'on your plan' },
] as const satisfies readonly { pace: Pace; tone: string; called: string }[]

export function DatePath({ path }: { path: ForecastDay[] }) {
  const { locale } = useApp().settings
  const [measure, width] = useWidth<HTMLDivElement>(360)
  const dates = path.flatMap((week) => PACES.flatMap(({ pace }) => week[pace]?.[CARDS] ?? []))
  const soonest = dates.reduce((least, date) => (date < least ? date : least), dates[0] ?? '')
  const span = Math.max(LEAST_SPAN, ...dates.map((date) => monthsLater(soonest, date)))
  const x = (index: number) => place(index, 0, path.length - 1, EDGE, width - EDGE)
  const y = (date: string) => place(monthsLater(soonest, date), 0, span, HEIGHT - BELOW, ABOVE)
  const lines = PACES.flatMap(({ pace, tone }) => {
    const dots = path.flatMap((week, index) => {
      const date = week[pace]?.[CARDS]
      return date ? [{ date, x: x(index), y: y(date) }] : []
    })
    const last = dots.at(-1)
    return last ? [{ pace, tone, dots, last }] : []
  })
  // The later of the two dates, the higher dot.
  const later = lines.reduce((top, line) => (line.last.y < top.last.y ? line : top), lines[0]!)
  const said = PACES.map(({ pace, called }) => {
    const [first, last] = [path[0]!, path.at(-1)!].map((week) => week[pace]?.[CARDS])
    const name = (date: string | null | undefined) => (date ? monthYear(date, locale) : 'no date')
    return `${called}: from ${name(first)} to ${name(last)}`
  }).join('. ')
  return (
    <div ref={measure}>
      <svg
        width="100%"
        height={HEIGHT}
        role="img"
        aria-label={`When your cards are paid off ${said}`}
      >
        {lines.map((line) => (
          <g key={line.pace} className={`hz-${line.tone}`}>
            <polyline
              points={line.dots.map((dot) => `${dot.x},${dot.y}`).join(' ')}
              className="hz-path"
            />
            {line.dots.map((dot) => (
              <circle key={dot.x} cx={dot.x} cy={dot.y} r={4} className="hz-solid" />
            ))}
            {/* The sooner of the two is named under its dot, so the names never meet. */}
            <text
              x={line.last.x}
              y={line.last.y + (line === later ? -OVER : UNDER)}
              textAnchor="end"
              className="hz-clear hz-strong"
            >
              {monthYear(line.last.date, locale)}
            </text>
          </g>
        ))}
        <text x={EDGE} y={HEIGHT - 6}>
          {shortDate(path[0]!.day, locale)}
        </text>
        <text x={width - EDGE} y={HEIGHT - 6} textAnchor="end">
          Today
        </text>
      </svg>
    </div>
  )
}
