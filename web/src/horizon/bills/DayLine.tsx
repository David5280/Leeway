// The Bills picture: the weeks ahead as one line of days. A stem stands on
// each day something is due, as tall as its amount and in the color of what
// it is. Under the line each paycheck has a bar, filled by the part of it
// that leaves for bills. Moving along it picks a day.

import { useId } from 'react'
import { useApp } from '../../lib/app'
import { addDays } from '../../lib/dates'
import { dayLabel, shortDate } from '../../lib/format'
import { shareText } from '../../lib/money'
import { Money } from '../../components/design/Money'
import { Legend, type LegendEntry } from '../Legend'
import { LINE_GAP, place, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { DUE_TONE, labelsFor, stemsOf, type PlacedStem } from './stems'
import type { DueKind, Paycheck, Weeks } from './weeks'

const HEIGHT = { wide: 380, narrow: 300 }
/** Room above the tallest stem for its words, and under the line for the paychecks. */
const ABOVE = 56
const BELOW = 78
/** A stem on a card stands this far beside the day's own. */
const BESIDE = 9
/** The paycheck's bar: how far under the line, and how thick. */
const BAR_DROP = 14
const BAR_HEIGHT = 14
/** Left free between one paycheck's bar and the next. */
const BAR_GAP = 6

const KIND_NAMES: readonly (readonly [DueKind, string])[] = [
  ['bill', 'Bills'],
  ['payment', 'Card payments'],
  ['on_card', 'Charged to a card'],
  ['event', 'Events to save for'],
]

export function DayLine({
  weeks,
  day,
  wide,
  onDay,
}: {
  weeks: Weeks
  day: number
  wide: boolean
  onDay: (day: number) => void
}) {
  const title = useId()
  const { settings, money } = useApp()
  const { today, days, paychecks } = weeks
  const stems = stemsOf(weeks)
  const most = Math.max(1, ...stems.map((stem) => stem.cents))
  const height = wide ? HEIGHT.wide : HEIGHT.narrow
  const baseline = height - BELOW
  const y = (cents: number) => baseline - (cents / most) * (baseline - ABOVE)
  return (
    <section className="hz-wide" aria-labelledby={title}>
      <h2 id={title}>What is due, day by day</h2>
      <p className="hz-hint">Under each paycheck is how much of it leaves for bills.</p>
      <div className="hz-hint">
        <Legend entries={legendOf(weeks)} />
      </div>
      <Scrubber
        label="The day to look at"
        valueText={dayLabel(addDays(today, day), settings.locale)}
        value={day}
        most={days - 1}
        height={height}
        valueAt={(across, width) =>
          Math.min(days - 1, Math.floor(place(across, 0, width, 0, days)))
        }
        onChange={onDay}
      >
        {(width) => {
          const x = (at: number) => place(at, 0, days, 0, width)
          const placed = stems.map((stem) => ({
            ...stem,
            // The middle of its day, or just beside it.
            x: x(stem.day + 0.5) + (stem.onCard ? BESIDE : 0),
            top: y(stem.cents),
          }))
          return (
            <>
              {day > 0 && (
                <line
                  x1={x(day + 0.5)}
                  x2={x(day + 0.5)}
                  y1={ABOVE - 20}
                  y2={baseline}
                  className="hz-cursor"
                />
              )}
              {placed.map((stem) => (
                <StemMark key={stem.key} stem={stem} y={y} />
              ))}
              {labelsFor(placed, width, money).map((label) => (
                <g key={label.key}>
                  <text x={label.x} y={label.y - LINE_GAP} textAnchor="middle" className="hz-clear">
                    {label.name}
                  </text>
                  <text x={label.x} y={label.y} textAnchor="middle" className="hz-clear hz-strong">
                    <Money as="tspan" cents={label.cents} />
                  </text>
                </g>
              ))}
              <line x1={0} x2={width} y1={baseline} y2={baseline} className="hz-baseline" />
              {paychecks.map((paycheck) => (
                <PaycheckBar
                  key={paycheck.startDay}
                  paycheck={paycheck}
                  from={x(paycheck.startDay)}
                  to={x(paycheck.endDay)}
                  baseline={baseline}
                />
              ))}
            </>
          )
        }}
      </Scrubber>
    </section>
  )
}

/** The kinds of money in the drawing, and nothing it does not hold. */
function legendOf(weeks: Weeks): LegendEntry[] {
  const kinds = new Set(stemsOf(weeks).flatMap((stem) => stem.due.map((one) => one.kind)))
  return KIND_NAMES.filter(([kind]) => kinds.has(kind)).map(([kind, name]) => [
    DUE_TONE[kind],
    name,
  ])
}

/** A day's money, one piece on the next, with a dot at the top of each. */
function StemMark({ stem, y }: { stem: PlacedStem; y: (cents: number) => number }) {
  let below = 0
  const pieces = stem.due.map((one) => {
    const from = below
    below += one.cents
    return { ...one, bottom: y(from), top: y(below) }
  })
  return pieces.map(({ key, kind, bottom, top }) => (
    <g key={key} className={`hz-${DUE_TONE[kind]} hz-stem`}>
      <line x1={stem.x} x2={stem.x} y1={bottom} y2={top} />
      <circle cx={stem.x} cy={top} r={5.5} />
    </g>
  ))
}

/** A paycheck under its days: its date, and the part of it that leaves for bills. */
function PaycheckBar({
  paycheck: { payday, share, whole },
  from,
  to,
  baseline,
}: {
  paycheck: Paycheck
  from: number
  to: number
  baseline: number
}) {
  const { settings } = useApp()
  const room = to - from - BAR_GAP
  const top = baseline + BAR_DROP
  const words = share === null ? [] : shareWords(share, whole)
  const said = words.find((one) => textWidth(one) <= room)
  const date = payday && shortDate(payday, settings.locale)
  if (room <= 0) return null
  return (
    <g>
      {payday && (
        <line x1={from} x2={from} y1={baseline} y2={baseline + BELOW} className="hz-payday" />
      )}
      {share !== null && (
        <>
          <rect x={from} y={top} width={room} height={BAR_HEIGHT} className="hz-track" />
          <rect
            x={from}
            y={top}
            width={room * Math.min(1, share)}
            height={BAR_HEIGHT}
            className={`hz-fill hz-${share > 1 ? 'owe' : 'bills'}`}
          />
        </>
      )}
      {date && textWidth(date) <= room && (
        <text x={from + BAR_GAP} y={top + BAR_HEIGHT + LINE_GAP} className="hz-strong">
          {date}
        </text>
      )}
      {said && (
        <text x={from + BAR_GAP} y={top + BAR_HEIGHT + 2 * LINE_GAP}>
          {said}
        </text>
      )}
    </g>
  )
}

/** What a bar says, the longest first; one whose days run off the end says it is not all. */
const shareWords = (share: number, whole: boolean): string[] => {
  const percent = shareText(share)
  return whole ? [`${percent} to bills`, percent] : [`${percent} so far`]
}
