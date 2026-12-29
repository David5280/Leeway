// The columns of the next year of paychecks (PaycheckYear.tsx): one for each,
// in layers by where its money goes, over the months they land in.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortMonth } from '../../lib/format'
import { labelEvery, textWidth } from '../picture/scale'
import { monthStarts, type PaycheckYearData, type YearPaycheck } from '../../lib/yearAhead'

const ABOVE = 6
/** Under the drawing for the months. */
const BELOW = 24
/** The part of a paycheck's place that it fills. */
const COLUMN_SHARE = 0.76
/** How tall free money has to be drawn for its amount to sit on it. */
const WORDS_HEIGHT = 19

export function PaycheckColumns({
  year: { paychecks, paycheckCents, everydayCents },
  picked,
  width,
  height,
}: {
  year: PaycheckYearData
  picked: number | null
  width: number
  height: number
}) {
  const { settings, money } = useApp()
  const { locale } = settings
  const room = width / paychecks.length
  /** Where a paycheck's column starts. */
  const left = (index: number) => (index + (1 - COLUMN_SHARE) / 2) * room
  const mostShort = Math.max(0, ...paychecks.map((one) => -one.freeCents))
  const scale = (height - ABOVE - BELOW) / Math.max(1, paycheckCents + mostShort)
  const baseline = ABOVE + paycheckCents * scale
  const starts = monthStarts(paychecks)
  const names = starts.map((index) => shortMonth(paychecks[index]!.payday, locale))
  // Wide enough, each says what it leaves; narrower, moving along it does.
  const amountsFit = paychecks.every((one) => textWidth(money(one.freeCents)) <= room)
  const every = labelEvery(names, starts.map(left))
  return (
    <>
      {paychecks.map((one, index) => (
        <g
          key={one.payday}
          className={picked !== null && picked !== index ? 'hz-dimmed' : undefined}
        >
          {layersOf(one, everydayCents, paycheckCents).map(({ tone, from, to }) => (
            <rect
              key={tone}
              x={left(index)}
              y={baseline - to * scale}
              width={room * COLUMN_SHARE}
              height={(to - from) * scale}
              className={`hz-layer hz-${tone}`}
            />
          ))}
        </g>
      ))}
      <line x1={0} x2={width} y1={baseline} y2={baseline} className="hz-baseline" />
      {amountsFit &&
        paychecks.map(({ payday, freeCents }, index) => (
          <text
            key={payday}
            x={(index + 0.5) * room}
            y={baseline - 7}
            textAnchor="middle"
            className={freeCents * scale >= WORDS_HEIGHT ? 'hz-on-fill' : 'hz-clear hz-strong'}
          >
            <Money as="tspan" cents={freeCents} />
          </text>
        ))}
      {starts.map(
        (index, nth) =>
          nth % every === 0 &&
          left(index) + textWidth(names[nth]!) <= width && (
            <text key={index} x={left(index)} y={height - 5}>
              {names[nth]}
            </text>
          ),
      )}
    </>
  )
}

/** A paycheck's layers from the line up, in cents; what it lacks hangs under the line. */
function layersOf(
  { freeCents, billsCents }: YearPaycheck,
  everydayCents: number,
  topCents: number,
) {
  const free = Math.max(0, freeCents)
  return [
    { tone: 'free', from: 0, to: free },
    { tone: 'bills', from: free, to: Math.min(topCents, free + billsCents) },
    { tone: 'everyday', from: Math.min(topCents, free + billsCents), to: topCents },
    { tone: 'owe', from: Math.min(0, freeCents), to: 0 },
  ].filter(({ from, to }) => to > from)
}
