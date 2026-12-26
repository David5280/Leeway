// The first part of the picture: today until a payday about six weeks out. Above the
// line is the money in checking, each day in the colors of what it is for,
// with a step where a bill leaves and a jump where a paycheck lands. Below it,
// on the same scale, is what is still owed.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { addDays } from '../../lib/dates'
import type { Horizon, Outcome } from '../outcome'
import { layerAreas, owedOnDay, startsWith, type DrawnStretch, type LayerKind } from './layers'
import { areaPath, LINE_GAP, linePath, place, REACH, textWidth, type MoneyScale } from './scale'
import { TodayStack, type CardsHandle, type StackPart } from './TodayStack'

const LAYER_TONE: Record<LayerKind, string> = {
  spare: 'free',
  bills: 'bills',
  everyday: 'everyday',
  fun: 'fun',
}
/** Between the stack and the days after it. */
const STACK_GAP = 8
/** Today's payment, taken off what is owed, is named when it is drawn this tall. */
const PAID_LABEL_ROOM = 26

/** The width of today's stack, a day's place to its right, and where the days end. */
export function weeksAcross(width: number, wide: boolean, lastDay: number) {
  const stack = wide ? 136 : 72
  const from = stack + STACK_GAP
  return {
    stack,
    right: width,
    x: (day: number) => place(day, 0, lastDay, from, width),
    dayAt: (x: number) => place(x, from, width, 0, lastDay),
  }
}

/** Today's money by job, bottom to top. */
export function stackParts(outcome: Outcome, running: DrawnStretch | undefined): StackPart[] {
  const { share } = outcome
  const bills = running?.due ?? []
  const billsCents = bills.reduce((sum, item) => sum + item.cents, running?.keptCents ?? 0)
  return [
    { tone: 'owe', label: 'Debt', cents: share.toCardsCents },
    { tone: 'save', label: 'Savings', cents: share.toSavingsCents },
    { tone: 'bills', label: 'Bills', cents: billsCents },
    { tone: 'everyday', label: 'Essentials', cents: running?.everydayCents ?? 0 },
    { tone: 'fun', label: 'Fun', cents: share.funCents },
    { tone: 'free', label: 'No job yet', cents: share.unplannedCents },
  ]
}

export function SixWeeks({
  horizon,
  outcome,
  stretches,
  scale,
  width,
  wide,
  day,
  handle,
}: {
  horizon: Horizon
  outcome: Outcome
  stretches: DrawnStretch[]
  scale: MoneyScale
  width: number
  wide: boolean
  /** The day looked at; null while the owner looks elsewhere. */
  day: number | null
  handle: CardsHandle | null
}) {
  const lastDay = stretches.at(-1)?.endDay ?? 1
  const across = weeksAcross(width, wide, lastDay)
  return (
    <>
      {stretches.map((stretch) => (
        <StretchLayers key={stretch.startDay} stretch={stretch} across={across} scale={scale} />
      ))}
      <Owed outcome={outcome} lastDay={lastDay} across={across} scale={scale} wide={wide} />
      <line x1={0} x2={width} y1={scale.baseline} y2={scale.baseline} className="hz-baseline" />
      {stretches.map(
        (stretch, index) =>
          stretch.paid && (
            <PaydayMark
              key={stretch.startDay}
              stretch={stretch}
              today={horizon.today}
              tightest={index === outcome.tightest}
              across={across}
              scale={scale}
            />
          ),
      )}
      <DueMarks stretches={stretches} across={across} baseline={scale.baseline} />
      {day !== null && day > 0 && (
        <line
          x1={across.x(day)}
          x2={across.x(day)}
          y1={scale.baseline - 150}
          y2={scale.height - 6}
          className="hz-cursor"
        />
      )}
      <TodayStack
        parts={stackParts(outcome, stretches[0])}
        width={across.stack}
        scale={scale}
        handle={handle}
      />
    </>
  )
}

type Across = ReturnType<typeof weeksAcross>

/** A stretch's money, layer on layer. */
function StretchLayers({
  stretch,
  across,
  scale,
}: {
  stretch: DrawnStretch
  across: Across
  scale: MoneyScale
}) {
  const y = (cents: number) => scale.baseline - cents * scale.held
  return layerAreas(stretch).map(({ kind, edge }) => (
    <path
      key={kind}
      className={`hz-${LAYER_TONE[kind]} hz-layer`}
      d={areaPath(
        edge.map(({ day, top }) => [across.x(day), y(top)]),
        edge.map(({ day, bottom }) => [across.x(day), y(bottom)]),
      )}
    />
  ))
}

/** Between a payday's line and its words. */
const WORDS_GAP = 6
/** How much spare money has to be drawn for its words to sit on it. */
const WORDS_HEIGHT = 22

/** The payday a stretch starts on, its usual paycheck, and about what that leaves spare. */
function PaydayMark({
  stretch,
  today,
  tightest,
  across,
  scale,
}: {
  stretch: DrawnStretch
  today: string
  tightest: boolean
  across: Across
  scale: MoneyScale
}) {
  const { settings, money } = useApp()
  const { baseline } = scale
  const start = across.x(stretch.startDay)
  const top = baseline - startsWith(stretch) * scale.held
  const short = stretch.spareCents < 0
  // Too little spare to hold the words leaves them over other layers, in a light of their own.
  const onFill = stretch.spareCents * scale.held >= WORDS_HEIGHT
  // A payday a day or two away moves its words clear of the handle on today's stack.
  const wordsAt = Math.max(start, across.stack + REACH) + WORDS_GAP
  const room = across.x(stretch.endDay) - wordsAt
  const widthWith = (cents: number, words: string) =>
    textWidth(money(cents)) + textWidth(` ${words}`)
  const spareCents = Math.abs(stretch.spareCents)
  const words = short ? ['short'] : ['spare, tightest', 'spare'].slice(tightest ? 0 : 1)
  // The most that fits before the next payday; a week between them holds the amount alone.
  const said = words.find((word) => widthWith(spareCents, word) <= room)
  return (
    <g>
      <line x1={start} x2={start} y1={top - 8} y2={baseline} className="hz-payday" />
      <text x={wordsAt} y={top - 10 - LINE_GAP} className="hz-strong">
        {shortDate(addDays(today, stretch.startDay), settings.locale)}
      </text>
      {widthWith(stretch.startCents, 'about') <= room && (
        <text x={wordsAt} y={top - 10}>
          about <Money as="tspan" cents={stretch.startCents} />
        </text>
      )}
      <text
        x={wordsAt}
        y={baseline - 6}
        className={`${short ? 'hz-short' : ''} ${onFill ? 'hz-on-fill' : 'hz-clear'}`}
      >
        <Money as="tspan" cents={spareCents} />
        {said && ` ${said}`}
      </text>
    </g>
  )
}

/** The least space between two names along the line. */
const NAME_GAP = 10

/** Every day something is due, in order, with its name wherever that does not run into the one before. */
export function dueMarks(stretches: DrawnStretch[], across: Across) {
  // Clear of the handle on today's stack, which can come down to the line.
  let taken = across.stack + REACH - NAME_GAP
  return stretches
    .flatMap((stretch) => stretch.due)
    .map((item) => {
      const x = across.x(item.day)
      const name = shortName(item.name)
      const width = textWidth(name)
      // A name by the right edge ends at its dot, so it is never cut off.
      const atEdge = across.right - x < width / 2
      const from = atEdge ? x - width : x - width / 2
      const named = from >= taken + NAME_GAP
      if (named) taken = from + width
      return { key: `${item.name}-${item.day}`, x, atEdge, name: named ? name : null }
    })
}

/** A dot on the line for each day something is due. */
function DueMarks({
  stretches,
  across,
  baseline,
}: {
  stretches: DrawnStretch[]
  across: Across
  baseline: number
}) {
  return dueMarks(stretches, across).map(({ key, x, atEdge, name }) => (
    <g key={key}>
      <circle cx={x} cy={baseline} r={4.5} className="hz-due" />
      {name && (
        <text x={x} y={baseline + 21} textAnchor={atEdge ? 'end' : 'middle'}>
          {name}
        </text>
      )}
    </g>
  ))
}

/** The first word of a name, enough beside its dot; the readout gives the rest. */
export const shortName = (name: string): string => name.split(/\s+/)[0]!

/** What is still owed, day by day, and today's payment taken off the top of it. */
function Owed({
  outcome,
  lastDay,
  across,
  scale,
  wide,
}: {
  outcome: Outcome
  lastDay: number
  across: Across
  scale: MoneyScale
  wide: boolean
}) {
  if (!outcome.ahead || outcome.owedCents === 0) return null
  const { owedByMonth } = outcome.ahead.now
  const paid = outcome.share.toCardsCents * scale.owed
  const y = (cents: number) => scale.baseline + cents * scale.owed
  const days = [0, lastDay / 2, lastDay]
  const edge = days.map((day): [number, number] => [across.x(day), y(owedOnDay(owedByMonth, day))])
  const left = owedByMonth[0]!
  return (
    <g className="hz-owe">
      {paid > 0 && (
        <rect
          x={0.75}
          y={scale.baseline + 1}
          width={across.stack - 1.5}
          height={paid}
          className="hz-paid"
        />
      )}
      {paid >= PAID_LABEL_ROOM && (
        <text x={8} y={scale.baseline + paid / 2 + 6}>
          {wide ? 'Paid today' : 'Paid'}
        </text>
      )}
      {left > 0 && (
        <>
          <path
            className="hz-debt"
            d={areaPath(
              edge,
              days.map((day) => [across.x(day), scale.baseline]),
            )}
          />
          <path className="hz-debt-edge" d={linePath(edge)} />
        </>
      )}
      <text
        x={across.x(0) + 12}
        y={scale.baseline + Math.max(44, (left * scale.owed) / 2 + 6)}
        className={wide ? 'hz-strong hz-large' : 'hz-strong'}
      >
        {left > 0 ? (
          <>
            <Money as="tspan" cents={left} /> left to pay off
          </>
        ) : (
          'Nothing left to pay off'
        )}
      </text>
    </g>
  )
}
