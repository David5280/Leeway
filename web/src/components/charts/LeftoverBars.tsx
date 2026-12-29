// What each paycheck of the year ahead leaves, a bar a paycheck from one line:
// green above it for what is free, red below it for what is missing. Every
// month is named under its first paycheck where there is room. Tap one for
// what it leaves and what is due from it.

import { useApp } from '../../lib/app'
import { axisFormat, niceTicks, textWidth } from '../../lib/chartScale'
import { shortDate, shortMonth } from '../../lib/format'
import { useWidth } from '../../lib/useWidth'
import { monthStarts, type YearPaycheck } from '../../lib/yearAhead'
import { Money } from '../design/Money'
import { ChartFrame, PointerLayer, Readout, usePointer, ValueAxis } from './parts'
import { barLayout } from './PeriodBars'

export function LeftoverBars({ paychecks }: { paychecks: YearPaycheck[] }) {
  const { settings, money } = useApp()
  const [measure, width] = useWidth<HTMLDivElement>(540)
  const values = paychecks.map((one) => one.freeCents)
  const axis = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4)
  const format = axisFormat(axis.values, settings)
  const layout = barLayout(paychecks.length, width, axis.values.map(format), [])
  const { height, left, right, top, bottom, slot, barWidth } = layout
  const y = (cents: number) =>
    top + ((axis.high - cents) / Math.max(1, axis.high - axis.low)) * (bottom - top)
  const positions = paychecks.map((_, i) => left + slot * i + slot / 2)
  const pointer = usePointer(positions, width)
  const picked = paychecks[pointer.active]
  const nameOf = (i: number) => shortMonth(paychecks[i]!.payday, settings.locale)
  const starts = monthStarts(paychecks)
  const room = Math.max(...starts.map((i) => textWidth(nameOf(i)))) + 10
  const named = spaced(starts, (i) => positions[i]!, room)
  return (
    <ChartFrame
      measure={measure}
      width={width}
      height={height}
      name="What each paycheck leaves"
      description={paychecks
        .map((one) => `${shortDate(one.payday, settings.locale)}: ${money(one.freeCents)}`)
        .join('. ')}
      readout={
        picked && (
          <Readout
            x={positions[pointer.active]!}
            chartWidth={width}
            title={shortDate(picked.payday, settings.locale)}
            lines={linesOf(picked)}
          />
        )
      }
    >
      <ValueAxis ticks={axis.values} y={y} left={left} right={right} format={format} />
      <g aria-hidden="true">
        {paychecks.map((one, i) => (
          <rect
            key={one.payday}
            x={positions[i]! - barWidth / 2}
            y={Math.min(y(0), y(one.freeCents))}
            width={barWidth}
            height={Math.abs(y(0) - y(one.freeCents))}
            rx={Math.min(3, barWidth / 2)}
            fill={one.freeCents < 0 ? 'var(--tone-problem)' : 'var(--tone-in)'}
            opacity={picked && picked !== one ? 0.55 : 1}
          />
        ))}
        {named.map((i) => (
          <text key={i} x={positions[i]!} y={height - 8} textAnchor="middle" className="chart-axis">
            {nameOf(i)}
          </text>
        ))}
      </g>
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

/** Those of the places given that stand at least `room` apart, from the first on. */
function spaced(places: number[], at: (place: number) => number, room: number): number[] {
  const kept: number[] = []
  for (const place of places) {
    const last = kept.at(-1)
    if (last === undefined || at(place) - at(last) >= room) kept.push(place)
  }
  return kept
}

/** A tapped paycheck: what it leaves, and what is due from it. */
const linesOf = ({ freeCents, billsCents }: YearPaycheck) => [
  <>
    <Money cents={Math.abs(freeCents)} /> {freeCents < 0 ? 'short' : 'free'}
  </>,
  billsCents === 0 ? (
    'Nothing due from it'
  ) : (
    <>
      <Money cents={billsCents} /> in bills
    </>
  ),
]
