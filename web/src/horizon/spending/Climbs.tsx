// The Spending picture: each paycheck's everyday spending climbing day by day
// toward the line it was held to, in the colors of what it was for, and what
// ran past the line in the color of money owed. The running one carries on,
// dotted, to where it is heading. Moving along it picks a day.

import type { ReactNode } from 'react'
import { holidaysOf } from '../../../../server/src/domain/usualSpending'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { addDays, daysBetween } from '../../lib/dates'
import { dayLabel, shortDate } from '../../lib/format'
import { Legend, type LegendEntry } from '../Legend'
import { areaPath, linePath, place, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import {
  climbOf,
  isToday,
  JOBS,
  lengthOf,
  lookAt,
  offsetOf,
  standingOn,
  type Climb,
  type Look,
  type SpendingLately,
  type SpendingStretch,
} from './view'

const HEIGHT = { wide: 340, narrow: 250 }
/** Room above the highest climb for its amount, and under the line for the dates. */
const ABOVE = 46
const BELOW = 28
/** From a mark to its words. */
const WORDS_GAP = 6
/** Two lines of words need this much between them. */
const LINE_GAP = 19

const JOB_TONE = { everyday: 'everyday', fun: 'fun', unsorted: 'bills' } as const
const JOB_NAME = { everyday: 'Essentials', fun: 'Fun', unsorted: 'Not sorted yet' } as const

/** Where a day and an amount are in the drawing. */
interface Scale {
  x: (day: number) => number
  y: (cents: number) => number
  baseline: number
}

export function Climbs({
  lately,
  look,
  wide,
  onLook,
  children,
}: {
  lately: SpendingLately
  look: Look
  wide: boolean
  onLook: (look: Look) => void
  /** What the picture comes to, in words. */
  children: ReactNode
}) {
  const { settings } = useApp()
  const { stretches, categories } = lately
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
  const { date, soFarCents } = standingOn(lately, look)
  return (
    <section className="hz-climbs" aria-labelledby="climbs">
      <h2 id="climbs">{stretches.length > 1 ? 'Each paycheck, day by day' : 'Day by day'}</h2>
      <p className="hz-hint">{children}</p>
      <div className="hz-hint hz-climbs-key">
        <Legend entries={legendOf(lately)} />
      </div>
      <Scrubber
        label="The day to look at"
        valueText={dayLabel(date, settings.locale)}
        value={offsetOf(lately, look)}
        most={lastDay}
        height={height}
        valueAt={(across, width) => place(across, 0, width, 0, allDays)}
        onChange={(offset) => onLook(lookAt(lately, offset))}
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
                  dimmed={index !== look.stretch}
                />
              ))}
              <line x1={0} x2={width} y1={baseline} y2={baseline} className="hz-baseline" />
              {!isToday(lately, look) && (
                <Cursor offset={offsetOf(lately, look)} cents={soFarCents} scale={scale} />
              )}
            </>
          )
        }}
      </Scrubber>
    </section>
  )
}

/** The colors in the drawing, and nothing it does not hold. */
function legendOf({ stretches, categories }: SpendingLately): LegendEntry[] {
  const jobs = JOBS.filter((job) => categories.some((one) => one.job === job))
  const past = stretches.some((one) => one.limitCents !== null && one.spentCents > one.limitCents)
  const colors = jobs.map((job): LegendEntry => [JOB_TONE[job], JOB_NAME[job]])
  return past ? [...colors, ['owe', 'Past the plan']] : colors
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
          <text x={left + WORDS_GAP} y={16} className="hz-quiet">
            Holidays
          </text>
        )}
      </g>
    )
  })
}

/** One stretch: what it was spent on, layer on layer, against its line. */
function StretchClimb({
  stretch,
  climb,
  from,
  scale,
  dimmed,
}: {
  stretch: SpendingStretch
  climb: Climb[]
  /** Days from the first one drawn to its first. */
  from: number
  scale: Scale
  dimmed: boolean
}) {
  const { settings } = useApp()
  const { limitCents } = stretch
  const start = scale.x(from)
  const end = scale.x(from + lengthOf(stretch))
  const dates = shortDate(stretch.start, settings.locale)
  return (
    <g className={dimmed ? 'hz-dimmed' : undefined}>
      <Layers climb={climb} from={from} scale={scale} />
      {limitCents !== null && (
        <>
          <PastPlan climb={climb} limitCents={limitCents} from={from} scale={scale} />
          <line
            x1={start + 1}
            x2={end - 1}
            y1={scale.y(limitCents)}
            y2={scale.y(limitCents)}
            className="hz-held"
          />
        </>
      )}
      <line
        x1={start}
        x2={start}
        y1={scale.baseline - 10}
        y2={scale.baseline}
        className="hz-payday"
      />
      {textWidth(dates) + WORDS_GAP <= end - start && (
        <text x={start} y={scale.baseline + 20} className="hz-quiet">
          {dates}
        </text>
      )}
      {stretch.projectedCents === null ? (
        <Total stretch={stretch} right={end} room={end - start} scale={scale} />
      ) : (
        <Heading stretch={stretch} from={from} scale={scale} />
      )}
    </g>
  )
}

/** Each day's edge, from nothing at the start of the first. */
const edgeOf = (climb: Climb[], valueOf: (day: Climb) => number, from: number, scale: Scale) =>
  [0, ...climb.map(valueOf)].map((cents, day): [number, number] => [
    scale.x(from + day),
    scale.y(cents),
  ])

function Layers({ climb, from, scale }: { climb: Climb[]; from: number; scale: Scale }) {
  // Refunds can take a kind of spending below zero; then there is none of it to draw.
  const upTo = (jobs: readonly (typeof JOBS)[number][]) => (day: Climb) =>
    jobs.reduce((sum, job) => sum + Math.max(0, day[job]), 0)
  return JOBS.map((job, index) => {
    const bottom = edgeOf(climb, upTo(JOBS.slice(0, index)), from, scale)
    const top = edgeOf(climb, upTo(JOBS.slice(0, index + 1)), from, scale)
    if (!climb.some((day) => day[job] > 0)) return null
    return <path key={job} className={`hz-${JOB_TONE[job]} hz-layer`} d={areaPath(top, bottom)} />
  })
}

/** What ran past the line. */
function PastPlan({
  climb,
  limitCents,
  from,
  scale,
}: {
  climb: Climb[]
  limitCents: number
  from: number
  scale: Scale
}) {
  if (climb.every((day) => day.totalCents <= limitCents)) return null
  const top = edgeOf(climb, (day) => Math.max(limitCents, day.totalCents), from, scale)
  const right = scale.x(from + climb.length)
  const line = scale.y(limitCents)
  // The first point is the start of the stretch, where nothing is spent yet.
  return (
    <path
      className="hz-owe hz-fill"
      d={areaPath(
        [[scale.x(from), line], ...top.slice(1)],
        [
          [scale.x(from), line],
          [right, line],
        ],
      )}
    />
  )
}

/** What a finished stretch came to, over its end. */
function Total({
  stretch,
  right,
  room,
  scale,
}: {
  stretch: SpendingStretch
  right: number
  room: number
  scale: Scale
}) {
  const { money } = useApp()
  const { spentCents, limitCents } = stretch
  if (textWidth(money(spentCents)) + WORDS_GAP > room) return null
  return (
    <text
      x={right - WORDS_GAP}
      y={scale.y(Math.max(spentCents, limitCents ?? 0)) - 8}
      textAnchor="end"
      className="hz-strong"
    >
      <Money as="tspan" cents={spentCents} />
    </text>
  )
}

/** Where the running stretch is heading: a dotted line to its end, and what it is held to. */
function Heading({
  stretch,
  from,
  scale,
}: {
  stretch: SpendingStretch
  from: number
  scale: Scale
}) {
  const { money } = useApp()
  const { spentCents, limitCents } = stretch
  const projectedCents = stretch.projectedCents!
  const now: [number, number] = [scale.x(from + stretch.days.length), scale.y(spentCents)]
  const end: [number, number] = [scale.x(from + lengthOf(stretch)), scale.y(projectedCents)]
  const room = end[0] - scale.x(from)
  const fits = (words: string) => textWidth(words) <= room
  // The plan first: it is what the rest is measured against.
  const planned = limitCents !== null && fits(money(limitCents))
  const named = planned && fits(`${money(limitCents)} planned`)
  const heading = fits(`about ${money(projectedCents)}`)
  const planY = scale.y(limitCents ?? 0) - 8
  const headingY = end[1] - 8
  const apart = !planned || Math.abs(planY - headingY) >= LINE_GAP
  return (
    <>
      <path d={linePath([now, end])} className="hz-heading" />
      <circle cx={now[0]} cy={now[1]} r={5} className="hz-due" />
      {planned && (
        <text x={end[0] - 2} y={planY} textAnchor="end" className="hz-strong hz-clear">
          <Money as="tspan" cents={limitCents} />
          {named && ' planned'}
        </text>
      )}
      {apart && heading && (
        <text x={end[0] - 2} y={headingY} textAnchor="end" className="hz-quiet hz-clear">
          about <Money as="tspan" cents={projectedCents} />
        </text>
      )}
    </>
  )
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
