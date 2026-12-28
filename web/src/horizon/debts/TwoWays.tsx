// The drawing beside what would bring the date closer (Closer.tsx): what is
// owed month by month as the owner spends now, and with the changes looked
// at, each down to the month it is gone.

import { CARDS, type Ahead } from '../../../../server/src/domain/horizon/ahead'
import { Money } from '../../components/design/Money'
import { useWidth } from '../../lib/useWidth'
import { useDoneDate } from '../../lib/useDoneDate'
import { place, textWidth } from '../picture/scale'

const HEIGHT = 240
/** Room over the lines, and under the baseline for a date. */
const ABOVE = 30
const BELOW = 28
const EDGE = 6
/** Years drawn when neither way ever ends. */
const NEVER_MONTHS = 60
/** How much further than the one that ends a way with no end is drawn. */
const PAST_END = 1.4

export interface Way {
  name: string
  tone: 'owe' | 'save'
  /** Null when nothing is left for the debts, so they never fall. */
  months: Ahead | null
}

const goneIn = ({ months }: Way) => months?.doneIn[CARDS] ?? null

/** Months across: to the last end, and past it when the other way never gets there. */
function spanOf(ways: Way[]): number {
  const ends = ways.map(goneIn).filter((end) => end !== null)
  if (ends.length === 0) return NEVER_MONTHS
  const last = Math.max(1, ...ends)
  return ends.length < ways.length ? Math.ceil(last * PAST_END) : last
}

export function TwoWays({
  today,
  ways,
  owedCents,
  paysToday,
}: {
  today: string
  ways: Way[]
  /** Owed once today's payment is in, and whether there is one. */
  owedCents: number
  paysToday: boolean
}) {
  const doneDate = useDoneDate(today)
  const [measure, width] = useWidth<HTMLDivElement>(360)
  const span = spanOf(ways)
  const most = Math.max(
    owedCents,
    ...ways.flatMap((way) => way.months?.owedByMonth.slice(0, span + 1) ?? []),
  )
  const x = (month: number) => place(month, 0, span, EDGE, width - EDGE)
  const y = (cents: number) => place(cents, 0, most, HEIGHT - BELOW, ABOVE)
  const pathOf = ({ months }: Way) =>
    // With nothing left for the debts, what is owed stays at best where it is.
    (months?.owedByMonth.slice(0, span + 1) ?? [owedCents, owedCents]).map(
      (cents, month, all) => `${x(months ? month : (month / (all.length - 1)) * span)},${y(cents)}`,
    )
  const said = ways.map((way) => `${way.name}: ${doneDate(goneIn(way))}`).join('. ')
  return (
    <div ref={measure}>
      <svg width="100%" height={HEIGHT} role="img" aria-label={`Debt gone. ${said}`}>
        <line
          x1={EDGE}
          x2={width - EDGE}
          y1={HEIGHT - BELOW}
          y2={HEIGHT - BELOW}
          className="hz-level"
        />
        <text x={EDGE} y={ABOVE - 12} className="hz-clear hz-strong">
          <Money as="tspan" cents={owedCents} /> {paysToday ? 'after today’s payment' : 'owed now'}
        </text>
        {ways.map((way) => {
          const end = goneIn(way)
          return (
            <g key={way.tone} className={`hz-${way.tone}`}>
              <polyline points={pathOf(way).join(' ')} className="hz-path" />
              {end !== null && (
                <EndOf x={x(end)} date={doneDate(end)} under={way.tone === 'save'} />
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** The month a way ends in: under the baseline for the sooner one and over it for the other, so they never meet. */
function EndOf({ x, date, under }: { x: number; date: string; under: boolean }) {
  const fits = x >= textWidth(date)
  return (
    <>
      <circle cx={x} cy={HEIGHT - BELOW} r={5} className="hz-solid" />
      <text
        x={x}
        y={under ? HEIGHT - 6 : HEIGHT - BELOW - 14}
        textAnchor={fits ? 'end' : 'start'}
        className="hz-clear hz-strong"
      >
        {date}
      </text>
    </>
  )
}
