// The spending pace chart: spending so far against a steady pace to a limit, a
// budget or a paycheck plan, with what runs past the limit in red and, when
// it is known, where the last four weeks' rate lands by the end of the period.

import { useId } from 'react'
import { useApp } from '../../lib/app'
import { axisFormat, axisIndices, spreadLabels } from '../../lib/chartScale'
import { addDays } from '../../lib/dates'
import { shortDate } from '../../lib/format'
import { useWidth } from '../../lib/useWidth'
import { Money } from '../design/Money'
import {
  edgeAnchor,
  paceAxis,
  paceEndLabels,
  paceFrame,
  paceState,
  spentLabel,
  steadyAt,
  type PaceLine,
  type PaceState,
} from './pace'
import {
  ActualLine,
  HoverMark,
  MovedSteadyText,
  OverLine,
  ProjectedLine,
  SpentDot,
  SteadyPace,
  steadyTextFor,
  TodayMarker,
} from './paceMarks'
import {
  ChartFrame,
  END_LABEL_GAP,
  EndLabel,
  PointerLayer,
  Readout,
  usePointer,
  ValueAxis,
} from './parts'

export function PaceChart({
  pace,
  isCurrent,
  name = 'Flexible spending pace',
  limitName = 'Budget',
}: {
  pace: PaceLine
  isCurrent: boolean
  /** What the chart follows, as a screen reader names it. */
  name?: string
  /** What the limit is, written at its end. */
  limitName?: string
}) {
  const { settings, money } = useApp()
  const [measure, width] = useWidth<HTMLDivElement>(640)
  const clipId = useId()

  const state = paceState(pace, isCurrent)
  const axis = paceAxis(
    pace.budgetCents,
    state.spentCents,
    state.projectedCents ?? state.spentCents,
  )
  const format = axisFormat(axis.values, settings)
  const ends = paceEndLabels(pace, state, limitName)
  const frame = paceFrame(
    width,
    axis.values.map(format),
    ends.map((label) => money(label.cents)),
  )
  const { left, right, top, bottom, height } = frame
  const x = (day: number) => left + ((right - left) * day) / Math.max(1, pace.days - 1)
  const y = (cents: number) => bottom - ((bottom - top) * cents) / axis.high

  const points = pace.cumulative.map((point, i) => ({ x: x(i), y: y(point.cents) }))
  const pointer = usePointer(
    points.map((p) => p.x),
    width,
  )
  const hovered = pace.cumulative[pointer.active]
  const endYs = spreadLabels(
    ends.map((label) => y(Math.min(label.cents, axis.high)) - 6),
    END_LABEL_GAP,
    top,
    bottom - END_LABEL_GAP / 2,
  )
  const today = points[state.lastIndex]
  // Today's amount, which the steady pace's label keeps clear of.
  const spent =
    state.running && today ? spentLabel(today, money(state.spentCents), left) : undefined
  const steady = { from: { x: x(0), y: y(0) }, to: { x: x(pace.days - 1), y: y(pace.budgetCents) } }
  const steadyText = steadyTextFor(pace, state, steady, { left, bottom }, today, spent?.box)

  return (
    <ChartFrame
      measure={measure}
      width={width}
      height={height}
      name={name}
      description={describePace(pace, state, limitName, money, settings.locale)}
      readout={
        hovered && (
          <Readout
            x={points[pointer.active]!.x}
            chartWidth={width}
            title={shortDate(hovered.date, settings.locale)}
            lines={[
              <>
                <Money cents={hovered.cents} /> spent
              </>,
              <>
                Steady pace <Money cents={steadyAt(pace.budgetCents, pointer.active, pace.days)} />
              </>,
            ]}
          />
        )
      }
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={left} y={top} width={Math.max(0, right - left)} height={bottom - top} />
        </clipPath>
        {/* Above the limit's line, where spending is drawn as a problem. */}
        <clipPath id={`${clipId}-over`}>
          <rect
            x={left}
            y={top}
            width={Math.max(0, right - left)}
            height={Math.max(0, steady.to.y - top)}
          />
        </clipPath>
        <linearGradient id={`${clipId}-fill`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--place-mark)" stopOpacity="0.22" />
          <stop offset="1" stopColor="var(--place-mark)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ValueAxis ticks={axis.values} y={y} left={left} right={right} format={format} />
      <DateAxis
        pace={pace}
        x={x}
        y={height - 8}
        maxLabels={Math.floor((right - left) / 90) + 1}
        locale={settings.locale}
      />
      {state.running && today && <TodayMarker x={today.x} top={top} bottom={bottom} />}
      <g clipPath={`url(#${clipId})`}>
        {pace.budgetCents > 0 && (
          <SteadyPace {...steady} left={left} right={right} label={steadyText} />
        )}
        <ActualLine points={points} bottom={bottom} fill={`url(#${clipId}-fill)`} />
        {state.over && (
          <g clipPath={`url(#${clipId}-over)`}>
            <OverLine points={points} limitY={steady.to.y} />
          </g>
        )}
        <ProjectedLine
          from={today}
          cents={state.projectedCents}
          to={(cents) => ({ x: x(pace.days - 1), y: y(cents) })}
        />
      </g>
      {/* A label moved off its usual place may cross the spending line, so it is drawn over it. */}
      <MovedSteadyText label={steadyText} />
      {spent && today && (
        <SpentDot at={today} cents={state.spentCents} x={spent.x} over={state.over} />
      )}
      {ends.map((label, i) => (
        <EndLabel
          key={label.name}
          x={right + 10}
          y={endYs[i]!}
          name={label.name}
          value={<Money as="tspan" cents={label.cents} />}
          tone={label.tone}
        />
      ))}
      {hovered && <HoverMark at={points[pointer.active]!} top={top} bottom={bottom} />}
      <PointerLayer
        left={left}
        top={top}
        width={right - left}
        height={bottom - top}
        handlers={pointer.handlers}
      />
    </ChartFrame>
  )
}

/** The chart in one sentence, for screen readers. */
function describePace(
  pace: PaceLine,
  state: PaceState,
  limitName: string,
  money: (cents: number) => string,
  locale: string,
): string {
  const by = shortDate(pace.cumulative.at(-1)?.date ?? pace.start, locale)
  const range = `${shortDate(pace.start, locale)} to ${shortDate(pace.end, locale)}`
  const heading =
    state.projectedCents === null ? '' : `, on track for ${money(state.projectedCents)}`
  return `${money(state.spentCents)} spent by ${by} against a ${money(pace.budgetCents)} ${limitName.toLowerCase()} for ${range}${heading}.`
}

/** The dates along the bottom: the period's first and last day and a few between. */
function DateAxis({
  pace,
  x,
  y,
  maxLabels,
  locale,
}: {
  pace: PaceLine
  x: (day: number) => number
  y: number
  maxLabels: number
  locale: string
}) {
  return (
    <g aria-hidden="true">
      {axisIndices(pace.days, maxLabels).map((index) => (
        <text
          key={index}
          x={x(index)}
          y={y}
          textAnchor={edgeAnchor(index, pace.days)}
          className="chart-axis"
        >
          {shortDate(addDays(pace.start, index), locale)}
        </text>
      ))}
    </g>
  )
}
