// The Spending picture: each paycheck's everyday spending climbing day by day
// toward the line it was held to, in the colors of what it was for, and what
// ran past the line in the color of money owed (StretchClimb.tsx). Moving
// along it picks a day.

import { useId, type ReactNode } from 'react'
import { holidaysOf } from '../../../../server/src/domain/usualSpending'
import { useApp } from '../../lib/app'
import { addDays, daysBetween } from '../../lib/dates'
import { dayLabel, periodWord } from '../../lib/format'
import { LIMIT_WORDS, limitPeriod } from '../../lib/spendingLimit'
import { Legend, type LegendEntry } from '../Legend'
import { place, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { JOB_TONE, StretchClimb, WORDS_GAP, type Scale } from './StretchClimb'
import {
  climbOf,
  isToday,
  JOBS,
  offsetOf,
  spotAt,
  standingOn,
  type SpendingLately,
  type Spot,
} from './view'

const HEIGHT = { wide: 340, narrow: 250 }
/** Room above the highest climb for its amount, and under the line for the dates. */
const ABOVE = 46
const BELOW = 28

const JOB_NAME = { everyday: 'Essentials', fun: 'Fun', unsorted: 'Not sorted yet' } as const

export function Climbs({
  lately,
  spot,
  wide,
  onSpot,
  children,
}: {
  lately: SpendingLately
  spot: Spot
  wide: boolean
  onSpot: (spot: Spot) => void
  /** What the picture comes to, in words. */
  children: ReactNode
}) {
  const title = useId()
  const { settings } = useApp()
  const { stretches, categories } = lately
  const word = limitPeriod(lately.by, periodWord(settings.period.kind))
  const first = stretches[0]!.start
  const allDays = daysBetween(first, stretches.at(-1)!.end) + 1
  const lastDay = daysBetween(first, lately.today)
  const height = wide ? HEIGHT.wide : HEIGHT.narrow
  const baseline = height - BELOW
  const most = Math.max(
    1,
    ...stretches.flatMap((one) => [one.spentCents, one.limitCents ?? 0, one.projectedCents ?? 0]),
  )
  const y = (cents: number) => baseline - (cents / most) * (baseline - ABOVE)
  const { date, soFarCents } = standingOn(lately, spot)
  return (
    <section className="hz-climbs" aria-labelledby={title}>
      <h2 id={title}>{stretches.length > 1 ? `Each ${word}, day by day` : 'Day by day'}</h2>
      <p className="hz-hint">{children}</p>
      <div className="hz-hint hz-climbs-key">
        <Legend entries={legendOf(lately)} />
      </div>
      <Scrubber
        label="The day to look at"
        valueText={dayLabel(date, settings.locale)}
        value={offsetOf(lately, spot)}
        most={lastDay}
        height={height}
        valueAt={(across, width) => place(across, 0, width, 0, allDays)}
        onChange={(offset) => onSpot(spotAt(lately, offset))}
      >
        {(width) => {
          const x = (day: number) => place(day, 0, allDays, 0, width)
          const scale = { x, y, baseline }
          return (
            <>
              <Holidays from={first} days={allDays} scale={scale} />
              {stretches.map((stretch, index) => (
                <StretchClimb
                  key={stretch.start}
                  stretch={stretch}
                  climb={climbOf(stretch, categories)}
                  from={daysBetween(first, stretch.start)}
                  scale={scale}
                  dimmed={index !== spot.stretch}
                />
              ))}
              <line x1={0} x2={width} y1={baseline} y2={baseline} className="hz-baseline" />
              {!isToday(lately, spot) && (
                <Cursor offset={offsetOf(lately, spot)} cents={soFarCents} scale={scale} />
              )}
            </>
          )
        }}
      </Scrubber>
    </section>
  )
}

/** The colors in the drawing, and nothing it does not hold. */
function legendOf({ by, stretches, categories }: SpendingLately): LegendEntry[] {
  const jobs = JOBS.filter((job) => categories.some((one) => one.job === job))
  const past = stretches.some((one) => one.limitCents !== null && one.spentCents > one.limitCents)
  const colors = jobs.map((job): LegendEntry => [JOB_TONE[job], JOB_NAME[job]])
  return by && past ? [...colors, ['owe', LIMIT_WORDS[by].past]] : colors
}

/** The weeks of holiday shopping behind everything, named, since they are never usual. */
function Holidays({ from, days, scale }: { from: string; days: number; scale: Scale }) {
  const end = addDays(from, days)
  const years = [...new Set([from.slice(0, 4), end.slice(0, 4)])].map(Number)
  return years.map((year) => {
    const season = holidaysOf(year)
    if (season.end <= from || season.start >= end) return null
    const left = scale.x(daysBetween(from, season.start))
    const width = scale.x(daysBetween(from, season.end)) - left
    return (
      <g key={year}>
        <rect x={left} y={0} width={width} height={scale.baseline} className="hz-season" />
        {textWidth('Holidays') + 2 * WORDS_GAP <= width && (
          <text x={left + WORDS_GAP} y={16}>
            Holidays
          </text>
        )}
      </g>
    )
  })
}

/** The day looked at. */
function Cursor({ offset, cents, scale }: { offset: number; cents: number; scale: Scale }) {
  // The end of that day, where what was spent by then is drawn.
  const x = scale.x(offset + 1)
  return (
    <>
      <line x1={x} x2={x} y1={ABOVE - 20} y2={scale.baseline} className="hz-cursor" />
      <circle cx={x} cy={scale.y(cents)} r={6} className="hz-due" />
    </>
  )
}
