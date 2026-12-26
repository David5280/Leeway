// The drawing on Activity: what the search comes to in each of the last
// twelve months, with a dashed line at an average one. The month still running
// is an outline, filled as far as it has got. Moving along it picks a month.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear, shortMonth } from '../../lib/format'
import { labelEvery, place, textWidth } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { amountOf, type Totals, type Way } from './monthTotals'

const HEIGHT = { wide: 260, narrow: 200 }
/** Room over the tallest bar for its amount, and under the line for the months. */
const ABOVE = 26
const BELOW = 24
/** The part of a month's width its bar takes. */
const BAR_SHARE = 0.72

export function MonthBars({
  totals: { months, averageMonth },
  way,
  picked,
  wide,
  onPick,
}: {
  totals: Totals
  way: Way
  /** The place of the month looked at. */
  picked: number
  wide: boolean
  onPick: (index: number) => void
}) {
  const { locale } = useApp().settings
  const height = wide ? HEIGHT.wide : HEIGHT.narrow
  const baseline = height - BELOW
  // A month of refunds alone has nothing to stand on the line.
  const amounts = months.map((month) => Math.max(0, amountOf(month, way)))
  const average = averageMonth ? Math.max(0, amountOf(averageMonth, way)) : 0
  const most = Math.max(1, average, ...amounts)
  const y = (cents: number) => baseline - (cents / most) * (baseline - ABOVE)
  const last = months.length - 1
  return (
    <Scrubber
      label="The month to look at"
      valueText={monthYear(months[picked]!.start, locale)}
      value={picked}
      most={last}
      height={height}
      valueAt={(across, width) =>
        Math.min(last, Math.floor(place(across, 0, width, 0, months.length)))
      }
      onChange={onPick}
    >
      {(width) => {
        const room = width / months.length
        const every = labelEvery(
          months.map((month) => shortMonth(month.start, locale)),
          months.map((_, index) => index * room),
        )
        return (
          <>
            {months.map((month, index) => {
              const cents = amounts[index]!
              const middle = (index + 0.5) * room
              return (
                <g key={month.start} className={way === 'income' ? 'hz-save' : 'hz-owe'}>
                  <rect
                    x={middle - (room * BAR_SHARE) / 2}
                    y={y(cents)}
                    width={room * BAR_SHARE}
                    height={baseline - y(cents)}
                    rx={3}
                    className={`hz-month${index === picked ? ' hz-picked' : ''}${month.current ? ' hz-running' : ''}`}
                  />
                  {index === picked && cents > 0 && (
                    <AmountOver cents={cents} middle={middle} y={y(cents) - 7} width={width} />
                  )}
                  {(last - index) % every === 0 && (
                    <text
                      x={middle}
                      y={height - 5}
                      textAnchor="middle"
                      className={index === picked ? 'hz-strong' : undefined}
                    >
                      {shortMonth(month.start, locale)}
                    </text>
                  )}
                </g>
              )
            })}
            {average > 0 && (
              <line x1={0} x2={width} y1={y(average)} y2={y(average)} className="hz-average-line" />
            )}
            <line x1={0} x2={width} y1={baseline} y2={baseline} className="hz-baseline" />
          </>
        )
      }}
    </Scrubber>
  )
}

/** The amount over the month looked at, kept inside the drawing at either end. */
function AmountOver({
  cents,
  middle,
  y,
  width,
}: {
  cents: number
  middle: number
  y: number
  width: number
}) {
  const { money } = useApp()
  const half = textWidth(money(cents)) / 2
  return (
    <text
      x={Math.min(width - half, Math.max(half, middle))}
      y={y}
      textAnchor="middle"
      className="hz-clear hz-strong"
    >
      <Money as="tspan" cents={cents} />
    </text>
  )
}
