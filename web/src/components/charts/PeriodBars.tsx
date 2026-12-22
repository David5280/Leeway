// Bars per budget period, each labeled with its amount, against the budget.
// Bars are plain, green for money in, and red only where spending went over
// its budget. When only part of a bar is what the budget covers, that part is
// drawn solid over the whole bar drawn light, and only that part is judged
// against the line. A period with nothing in it keeps a stub on the baseline,
// so the gap reads as $0 rather than a missing period.

import { useApp } from '../../lib/app'
import {
  axisFormat,
  niceTicks,
  textWidth,
  type Ticks,
  RUNNING_FILL_OPACITY,
} from '../../lib/chartScale'
import { formatMoney, type MoneyOptions, type Precision } from '../../lib/money'
import { Money } from '../design/Money'
import { useWidth } from '../../lib/useWidth'
import { ChartFrame, EndLabel, PointerLayer, Readout, usePointer, ValueAxis } from './parts'

export interface PeriodBar {
  label: string
  cents: number
  /** The period still running; it is drawn lighter, as it is still filling up. */
  current: boolean
  /** The period the page is about, always dated, in bold; left out, that is the running one. */
  shown?: boolean
  /**
   * The part of the bar the level covers, such as spending in categories with
   * a budget: drawn solid and alone judged against the level. Left out, the
   * whole bar is.
   */
  coveredCents?: number
}

/** How strongly the part of a bar the level does not cover is drawn. */
const UNCOVERED_OPACITY = 0.35

/** A bar with rounded top corners only, so it sits flat on the baseline. */
export function barPath(x: number, y: number, width: number, bottom: number): string {
  const height = bottom - y
  if (height <= 0) return ''
  const r = Math.min(4, width / 2, height)
  return `M${x},${bottom} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${bottom} Z`
}

/** The value axis: from zero to past the tallest bar or the budget, with headroom for amounts. */
export function barAxis(values: number[], budget: number | null): Ticks {
  return niceTicks(0, Math.max(budget ?? 0, ...values) * 1.12, 4)
}

/** How far a level's words (EndLabel) start past the plot's right edge. */
export const END_LABEL_GAP = 10

/**
 * The right gutter a level's words need: its name and its amount, each
 * measured a size up so bold figures never run off the edge, or a sliver
 * when the chart has no level.
 */
export function endGutter(endLines: string[]): number {
  if (endLines.length === 0) return 8
  const widest = Math.max(...endLines.map((line) => textWidth(line, 14)))
  return Math.max(64, END_LABEL_GAP + widest + 6)
}

/**
 * Where the bars go in a chart `width` pixels wide: the plot's edges and each
 * bar's slot and width, leaving gutters for the value labels on the left and
 * the level's words (`endLines`: its name and amount, or none) on the right.
 */
export function barLayout(count: number, width: number, tickLabels: string[], endLines: string[]) {
  const height = width < 420 ? 200 : 230
  const left = Math.max(0, ...tickLabels.map((label) => textWidth(label))) + 12
  const right = width - endGutter(endLines)
  // Each bar gets an equal slot and fills at most 62% of it.
  const slot = (right - left) / Math.max(1, count)
  return {
    height,
    left,
    right,
    top: 22,
    bottom: height - 28,
    slot,
    barWidth: Math.min(56, slot * 0.62),
  }
}

/**
 * How the amount over each bar is written: whole units when every one fits
 * its slot, then shortened ("$1.2K"), or null when even those crowd, so only
 * that of the period the page is about is shown.
 */
export function barPrecision(
  values: number[],
  slot: number,
  options: MoneyOptions,
): Precision | null {
  const fits = (precision: Precision) =>
    values.every((cents) => textWidth(formatMoney(cents, options, { precision }), 13) <= slot - 4)
  if (fits('whole')) return 'whole'
  return fits('compact') ? 'compact' : null
}

/**
 * Where the amount over a bar is centered: over the bar, moved in just enough
 * to stay inside the plot, so the newest bar's figure never runs into the
 * level's words at the right edge, nor the oldest into the value labels.
 */
export function amountCenter(center: number, labelWidth: number, left: number, right: number) {
  return Math.min(Math.max(center, left + labelWidth / 2), right - labelWidth / 2)
}

/** A bar's fill: green for money in, red for spending over its budget, plain otherwise. */
export function barTone(
  cents: number,
  budget: number | null,
  moneyIn: boolean,
  overIsProblem: boolean,
): string {
  if (moneyIn) return 'var(--tone-in)'
  return overIsProblem && budget !== null && cents > budget
    ? 'var(--tone-problem)'
    : 'var(--tone-muted)'
}

/**
 * Which bars get a date under them: every one when they fit, else every n-th
 * counted out from the period the page is about (`from`), so the gaps are even
 * and that period is always named.
 */
export function labelledBars(
  count: number,
  slot: number,
  labelRoom: number,
  from: number,
): Set<number> {
  const step = Math.max(1, Math.ceil(labelRoom / Math.max(1, slot)))
  const chosen = new Set<number>()
  for (let index = from % step; index < count; index += step) chosen.add(index)
  return chosen
}

/** Whether a bar is the period the page is about. */
const isShown = (bar: PeriodBar): boolean => bar.shown ?? bar.current

/** A period with nothing in it: a short stub on the baseline, so its slot is not mistaken for a gap. */
const STUB_HEIGHT = 2

export function PeriodBars({
  bars,
  budgetCents,
  label,
  levelName = 'Budget',
  moneyIn = false,
  overIsProblem = false,
}: {
  bars: PeriodBar[]
  /** The dashed level each bar reads against; null leaves it out. */
  budgetCents: number | null
  label: string
  /** What the level is, written at its end: the budget, or the usual period without one. */
  levelName?: string
  /** Money coming in, drawn green. */
  moneyIn?: boolean
  /** Whether going over the level is a problem, as spending over a budget is: those bars are red. */
  overIsProblem?: boolean
}) {
  const { settings, money } = useApp()
  const [measure, width] = useWidth<HTMLDivElement>(540)
  const budget = budgetCents !== null && budgetCents > 0 ? budgetCents : null
  // A period with net refunds draws as an empty bar rather than below the axis.
  const values = bars.map((bar) => Math.max(0, bar.cents))
  const axis = barAxis(values, budget)
  const format = axisFormat(axis.values, settings)
  const layout = barLayout(
    bars.length,
    width,
    axis.values.map(format),
    budget === null ? [] : [levelName, money(budget)],
  )
  const { height, left, right, top, bottom, slot, barWidth } = layout
  const y = (cents: number) => bottom - ((bottom - top) * cents) / axis.high
  const center = (i: number) => left + slot * i + slot / 2
  const positions = bars.map((_, i) => center(i))
  const pointer = usePointer(positions, width)
  const hovered = bars[pointer.active]
  const precision = barPrecision(values, slot, settings)
  // When the amounts crowd, only one is written, shortened: the period the page is about.
  const amountPrecision = (bar: PeriodBar) => precision ?? (isShown(bar) ? 'compact' : null)
  const amountWidth = (cents: number, p: Precision) =>
    textWidth(formatMoney(cents, settings, { precision: p }), 13)
  // Each date label needs its own width and a gap, so neighbors never touch.
  const labelRoom = Math.max(0, ...bars.map((bar) => textWidth(bar.label))) + 12
  // A page about a period older than these bars counts from the newest one.
  const from = bars.findLastIndex(isShown)
  const dateLabels = labelledBars(bars.length, slot, labelRoom, from < 0 ? bars.length - 1 : from)
  // What each bar is judged by: the part the level covers, never more than the bar.
  const covered = bars.map((bar, i) =>
    Math.max(0, Math.min(values[i]!, bar.coveredCents ?? values[i]!)),
  )
  const over = (i: number) => overIsProblem && budget !== null && covered[i]! > budget
  const budgetText = budget !== null ? `. ${levelName} ${money(budget)}.` : ''
  const empty = values.every((v) => v === 0)
  const coveredWords = (bar: PeriodBar, i: number) =>
    bar.coveredCents === undefined ? '' : `, ${money(covered[i]!)} of it in budgets`

  return (
    <ChartFrame
      measure={measure}
      width={width}
      height={height}
      name={label}
      description={`${bars.map((b, i) => `${b.label} ${money(b.cents)}${coveredWords(b, i)}${over(i) ? ' (over budget)' : ''}`).join(', ')}${budgetText}`}
      readout={
        hovered && (
          <Readout
            x={positions[pointer.active]!}
            chartWidth={width}
            title={hovered.label}
            lines={[
              <>
                <Money cents={hovered.cents} />
                {hovered.current ? ' so far' : ''}
              </>,
              ...(hovered.coveredCents === undefined
                ? []
                : [
                    <>
                      <Money cents={covered[pointer.active]!} /> in budgets
                    </>,
                  ]),
            ]}
          />
        )
      }
    >
      {/* With nothing to measure the scale means nothing, and its labels would crowd the note. */}
      {!empty && <ValueAxis ticks={axis.values} y={y} left={left} right={right} format={format} />}
      {bars.map((bar, i) => {
        const fill = barTone(covered[i]!, budget, moneyIn, overIsProblem)
        const x = center(i) - barWidth / 2
        // An empty period still gets a stub, so it reads as $0 and not as a gap.
        const whole = values[i]! > 0 ? y(values[i]!) : bottom - STUB_HEIGHT
        const part = covered[i]! < values[i]!
        return (
          <g key={bar.label} opacity={hovered && hovered !== bar ? 0.55 : 1} aria-hidden="true">
            {part && (
              <path
                d={barPath(x, whole, barWidth, bottom)}
                fill="var(--tone-muted)"
                fillOpacity={UNCOVERED_OPACITY}
              />
            )}
            <path
              d={barPath(x, part ? y(covered[i]!) : whole, barWidth, bottom)}
              fill={fill}
              // The running period is drawn lighter and outlined: it is still filling up.
              fillOpacity={bar.current ? RUNNING_FILL_OPACITY : 1}
              stroke={bar.current ? fill : 'none'}
              strokeWidth="1.5"
            />
          </g>
        )
      })}
      {budget !== null && (
        <>
          <line x1={left} x2={right} y1={y(budget)} y2={y(budget)} className="chart-line budget" />
          <EndLabel
            x={right + END_LABEL_GAP}
            y={y(budget) - 6}
            name={levelName}
            value={<Money as="tspan" cents={budget} />}
          />
        </>
      )}
      <g aria-hidden="true">
        {bars.map((bar, i) => {
          const amount = values[i]! > 0 ? amountPrecision(bar) : null
          return (
            <g key={bar.label}>
              {amount && (
                <text
                  x={amountCenter(center(i), amountWidth(values[i]!, amount), left, right)}
                  y={y(values[i]!) - 7}
                  textAnchor="middle"
                  className="chart-value ink halo"
                >
                  <Money as="tspan" cents={values[i]!} precision={amount} />
                </text>
              )}
              {dateLabels.has(i) && (
                <text
                  x={center(i)}
                  y={height - 8}
                  textAnchor="middle"
                  className={isShown(bar) ? 'chart-axis strong-label' : 'chart-axis'}
                >
                  {bar.label}
                </text>
              )}
            </g>
          )
        })}
      </g>
      {empty && (
        <text
          x={(left + right) / 2}
          y={(top + bottom) / 2}
          textAnchor="middle"
          className="chart-axis"
        >
          Nothing in these periods yet
        </text>
      )}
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
