// One paycheck of the Spending picture: what it was spent on, layer on layer,
// the line it was held to, what ran past that line, and what it came to or,
// while it runs, where it is heading.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { areaPath, LINE_GAP, linePath, textWidth } from '../picture/scale'
import { JOBS, lengthOf, type Climb, type SpendingStretch } from './view'

/** Where a day and an amount are in the drawing. */
export interface Scale {
  x: (day: number) => number
  y: (cents: number) => number
  baseline: number
}

/** From a mark to its words. */
export const WORDS_GAP = 6

/** The color each kind of spending wears (look.css). */
export const JOB_TONE = { everyday: 'everyday', fun: 'fun', unsorted: 'bills' } as const

export function StretchClimb({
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
