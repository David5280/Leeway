// The drawing of the last paychecks on the cards (CardsLately.tsx): for each,
// a bar up from what was owed by what went on them, and one down from there by
// what was paid, so where the last one ends is what is owed now.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { useWidth } from '../../lib/useWidth'
import { place, textWidth } from '../picture/scale'
import { flowRange, type FlowStep } from './flows'

const HEIGHT = 250
/** Room over the highest bar and under the lowest for an amount, and below that for the dates. */
const ABOVE = 24
const BELOW = 50
/** The part of a paycheck's place its two bars fill, and the gap between them. */
const BARS_SHARE = 0.72
const GAP = 3
/** An amount's distance from its bar, over it and under it. */
const OVER = 7
const UNDER = 18

export function CardFlows({ steps }: { steps: FlowStep[] }) {
  const { settings, money } = useApp()
  const [measure, width] = useWidth<HTMLDivElement>(360)
  const { least, most } = flowRange(steps)
  const y = (cents: number) => place(cents, most, least, ABOVE, HEIGHT - BELOW)
  const room = width / steps.length
  const barWidth = (room * BARS_SHARE - GAP) / 2
  const left = (index: number) => (index + (1 - BARS_SHARE) / 2) * room
  const said = steps
    .map(
      ({ start, putOn, paid }) =>
        `From ${shortDate(start, settings.locale)}: ${money(putOn.cents)} put on, ${money(0 - paid.cents)} paid`,
    )
    .join('. ')
  const amountsFit = steps.every(({ putOn, paid }) =>
    [putOn, paid].every(({ cents }) => textWidth(`+${money(Math.abs(cents))}`) <= room),
  )
  return (
    <div ref={measure}>
      <svg width="100%" height={HEIGHT} role="img" aria-label={said}>
        {steps.map(({ start, putOn, paid }, index) => {
          const lowest = y(Math.min(putOn.fromCents, putOn.toCents, paid.toCents))
          const bars = [
            { move: putOn, tone: 'owe', x: left(index) },
            { move: paid, tone: 'save', x: left(index) + barWidth + GAP },
          ]
          return (
            <g key={start}>
              {/* From here on, what is owed starts where the bar before it ended. */}
              <line
                x1={left(index) + (paid.cents === 0 ? barWidth : barWidth * 2 + GAP)}
                x2={index === steps.length - 1 ? width : left(index + 1)}
                y1={y(paid.toCents)}
                y2={y(paid.toCents)}
                className="hz-level"
              />
              {bars.map(({ move, tone, x }) => (
                <Bar
                  key={tone}
                  {...{ tone, x, amountsFit, cents: move.cents, width: barWidth }}
                  top={y(Math.max(move.fromCents, move.toCents))}
                  bottom={y(Math.min(move.fromCents, move.toCents))}
                  lowest={lowest}
                />
              ))}
              <text x={left(index)} y={HEIGHT - 6}>
                {shortDate(start, settings.locale)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** One amount as a bar, said over it when it adds to what is owed and under both when it takes off. */
function Bar({
  tone,
  x,
  width,
  top,
  bottom,
  lowest,
  cents,
  amountsFit,
}: {
  tone: string
  x: number
  width: number
  top: number
  bottom: number
  /** The foot of the lower of the paycheck's two bars, so an amount under one never runs into the other. */
  lowest: number
  cents: number
  amountsFit: boolean
}) {
  if (cents === 0) return null
  return (
    <>
      <rect
        {...{ x, width, y: top }}
        height={Math.max(2, bottom - top)}
        rx={3}
        className={`hz-solid hz-${tone}`}
      />
      {amountsFit && (
        <text
          x={x + width / 2}
          y={cents > 0 ? top - OVER : lowest + UNDER}
          textAnchor="middle"
          className="hz-clear hz-strong"
        >
          <Money as="tspan" cents={cents} sign="change" />
        </text>
      )}
    </>
  )
}
