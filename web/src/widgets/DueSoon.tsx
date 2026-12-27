// The next two weeks on Home's Paycheck by paycheck card: each bill and card
// payment due, soonest first, by day. A card's row leads with its statement
// balance, what leaves no interest, with its minimum under the name. What is
// charged to a card is paid with that card, so it is not listed. What is
// overdue is left to the paycheck rows above, which already say so in red.

import type { Forecast, ForecastItem } from '../api/client'
import { Money } from '../components/design/Money'
import { useApp } from '../lib/app'
import { addDays } from '../lib/dates'
import { shortDate } from '../lib/format'

type Bill = Extract<ForecastItem, { type: 'bill' }>

/** How far ahead the list looks, counting today. */
export const DUE_SOON_DAYS = 14

/** Rows shown at most: the rest are counted. */
const SHOWN = 5

/** The bills and card payments due from today through the next two weeks, soonest first. */
export function dueSoon(forecast: Forecast): Bill[] {
  const last = addDays(forecast.today, DUE_SOON_DAYS - 1)
  return forecast.weeks
    .flatMap((week) => week.items)
    .filter((item): item is Bill => item.type === 'bill' && !item.overdue && item.date <= last)
}

export function DueSoon({ forecast }: { forecast: Forecast }) {
  const due = dueSoon(forecast)
  const more = due.length - SHOWN
  return (
    <span className="due-soon">
      <span className="small muted due-soon-head">Next two weeks</span>
      {due.length === 0 && <span className="small muted">Nothing due from checking</span>}
      {due.slice(0, SHOWN).map((bill) => (
        <DueRow key={`${bill.date} ${bill.name}`} bill={bill} />
      ))}
      {more > 0 && <span className="small muted">{more} more in the weeks ahead</span>}
    </span>
  )
}

/** One day's bill: when, what, and how much; a card's minimum under its name. */
function DueRow({ bill }: { bill: Bill }) {
  const { settings } = useApp()
  const statement = bill.statementCents
  // A statement above the minimum is what to pay to owe no interest, so it leads.
  const leads = statement !== undefined && statement > bill.amountCents
  return (
    <span className="due-soon-row">
      <span className="num small paycheck-when">{shortDate(bill.date, settings.locale)}</span>
      <span className="small ellipsis">{bill.name}</span>
      <Money cents={leads ? statement : bill.amountCents} precision="cents" className="strong" />
      {leads && (
        <span className="small muted due-soon-detail">
          Costs no interest, or <Money cents={bill.amountCents} precision="cents" /> minimum
        </span>
      )}
    </span>
  )
}
