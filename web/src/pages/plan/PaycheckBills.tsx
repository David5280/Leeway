// Which paycheck pays what, on Bills and ahead: the six weeks ahead as one
// line, each payday a green mark, each bill a dot on its due day sized by
// its amount, below the line when it leaves checking and above it when it
// rides on a card (paid later as that card's payment). Under it, a row per
// paycheck: what leaves checking before the next payday, what goes on cards,
// and the bills by name. Every figure is the weeks ahead's own
// (get_forecast, grouped in paycheckWindows.ts). The rows say it in words, so
// the drawing stays out of screen readers.

import type { Forecast } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { useApp } from '../../lib/app'
import { addDays, daysBetween } from '../../lib/dates'
import { shortDate } from '../../lib/format'
import { dueItems, paycheckWindows, type DueItem, type PaycheckWindow } from './paycheckWindows'
import { paydaysIn } from '../../lib/paydayWindows'
import { useWidth } from '../../lib/useWidth'

/** The drawing's height, and where the line runs across it. */
const HEIGHT = 120
const AXIS = 66
/** Room at each end so a dot or label on the first or last day stays inside. */
const EDGE = 18

/** A dot's radius: grows with the square root of its amount, so area reads as money. */
export const dotRadius = (cents: number): number => Math.min(16, 3 + Math.sqrt(cents / 100) / 2.2)

/** The line of the weeks ahead: paydays as marks, bills as dots above or below. */
function Timeline({ forecast }: { forecast: Forecast }) {
  const { settings } = useApp()
  const [ref, width] = useWidth<HTMLDivElement>(340)
  const last = forecast.weeks.at(-1)?.end ?? forecast.today
  const span = Math.max(1, daysBetween(forecast.today, last))
  const x = (date: string) => EDGE + (daysBetween(forecast.today, date) / span) * (width - 2 * EDGE)
  // Dots on one day stack away from the line, each clear of the one before.
  const reach = new Map<string, number>()
  const place = (item: DueItem) => {
    const side = item.cardName ? -1 : 1
    const r = dotRadius(item.amountCents)
    const key = `${item.date}${side}`
    const from = reach.get(key) ?? 6
    reach.set(key, from + 2 * r + 2)
    return { cx: x(item.date), cy: AXIS + side * (from + r), r }
  }
  return (
    <div ref={ref} className="paycheck-bills-line" aria-hidden="true">
      <svg width={width} height={HEIGHT}>
        <line className="pb-axis" x1={EDGE} x2={width - EDGE} y1={AXIS} y2={AXIS} />
        {paydaysIn(forecast).map(({ date }) => (
          <g key={date} className="pb-payday">
            <line x1={x(date)} x2={x(date)} y1={10} y2={HEIGHT - 4} />
            <text x={x(date) + 4} y={10} className="pb-label">
              {shortDate(date, settings.locale)}
            </text>
          </g>
        ))}
        {dueItems(forecast).map((item) => (
          <circle
            key={item.key}
            className={item.cardName ? 'pb-dot pb-dot-card' : 'pb-dot'}
            {...place(item)}
          />
        ))}
      </svg>
    </div>
  )
}

/**
 * The bills in one window by name, those on a card after the card's own
 * name: "Rent $1,500.00 · Acme Card: Streaming $15.99, Water $40.00".
 */
export function itemWords(items: DueItem[], exact: (cents: number) => string): string {
  const listed = (from: DueItem[]) =>
    from.map((item) => `${item.name} ${exact(item.amountCents)}`).join(', ')
  const cards = new Set(items.flatMap((item) => item.cardName ?? []))
  // From checking first, as its total is the row's main figure.
  return [
    listed(items.filter((item) => !item.cardName)),
    ...[...cards].map((card) => `${card}: ${listed(items.filter((i) => i.cardName === card))}`),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** One paycheck's row: what leaves checking, what goes on cards, and the bills. */
function WindowRow({ window }: { window: PaycheckWindow }) {
  const { settings, exact } = useApp()
  const name = window.payday
    ? `${shortDate(window.payday, settings.locale)} paycheck`
    : `Before ${shortDate(addDays(window.end, 1), settings.locale)}`
  return (
    <span className="list-row pb-row">
      <span className="grow playbook-row-words">
        <span className="playbook-row-name">{name}</span>
        <span className="small muted">
          {window.items.length > 0 ? itemWords(window.items, exact) : 'No bills due'}
          {/* The weeks end before this paycheck does, so later bills are not in its figures. */}
          {!window.whole && ` (through ${shortDate(window.end, settings.locale)} only)`}
        </span>
      </span>
      <span className="pb-amounts">
        <b className="num">
          <Money cents={window.fromCheckingCents} precision="cents" />
        </b>
        {window.onCardsCents > 0 && (
          <span className="small muted">
            + <Money cents={window.onCardsCents} precision="cents" /> on cards
          </span>
        )}
      </span>
    </span>
  )
}

/** The card; nothing until the weeks ahead are read, or with no payday in them. */
export function PaycheckBills() {
  const forecast = useAction('get_forecast').data
  if (!forecast || paydaysIn(forecast).length === 0) return null
  return (
    <Card static="chart" label="Which paycheck pays what" className="stack-sm">
      <SectionHead icon="calendar" title="Which paycheck pays what" />
      <Timeline forecast={forecast} />
      <span className="pb-key small muted">
        <span>
          <span className="pb-swatch" /> From checking
        </span>
        <span>
          <span className="pb-swatch pb-swatch-card" /> On a card, paid with it
        </span>
      </span>
      <span className="playbook-rows">
        {paycheckWindows(forecast).map((window) => (
          <WindowRow key={window.start} window={window} />
        ))}
      </span>
    </Card>
  )
}
