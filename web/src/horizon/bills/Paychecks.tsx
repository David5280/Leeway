// Which paycheck pays what: each paycheck in the weeks ahead with how much of
// it leaves for bills, and everything it pays by name. A row opens the bill,
// the card, the trip or a goal to save for the event.

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { duePath } from '../../lib/billsDue'
import { addDays } from '../../lib/dates'
import { shortDate } from '../../lib/format'
import { shareText } from '../../lib/money'
import { eventLink, setAsideText } from '../../pages/plan/Ahead'
import { DUE_TONE } from './stems'
import type { Due, Paycheck, Weeks } from './weeks'

export function Paychecks({ weeks }: { weeks: Weeks }) {
  const shown = weeks.paychecks.filter((one) => one.payday !== null || one.due.length > 0)
  if (shown.length === 0) return null
  return (
    <section className="hz-block hz-low hz-pays" aria-labelledby="pays">
      <h2 id="pays">Which paycheck pays what</h2>
      {shown.map((paycheck) => (
        <PaycheckPart key={paycheck.startDay} paycheck={paycheck} today={weeks.today} />
      ))}
    </section>
  )
}

function PaycheckPart({ paycheck, today }: { paycheck: Paycheck; today: string }) {
  const { settings } = useApp()
  const { payday, due, leavesCents, share, endDay } = paycheck
  const on = (iso: string) => shortDate(iso, settings.locale)
  const title = payday ? `${on(payday)} paycheck` : `Before ${on(addDays(today, endDay))}`
  return (
    <section className="hz-group hz-bills" aria-label={title}>
      <h3>
        {title}{' '}
        <strong>
          <Money cents={leavesCents} precision="cents" />
        </strong>
      </h3>
      {share !== null && (
        <span className="hz-share-bar" aria-hidden="true">
          <span
            className={`hz-bar ${share > 1 ? 'hz-owe' : ''}`}
            style={{ width: `${Math.min(1, share) * 100}%` }}
          />
        </span>
      )}
      <p className="hz-hint">
        <About paycheck={paycheck} until={on(addDays(today, endDay - 1))} />
      </p>
      <ul>
        {due.map((one) => (
          <DueRow key={one.key} due={one} today={today} />
        ))}
      </ul>
    </section>
  )
}

/** How much of the paycheck its bills take, and what waits on a card. */
function About({
  paycheck: { payday, payCents, share, whole, due, onCardsCents },
  until,
}: {
  paycheck: Paycheck
  until: string
}) {
  const parts: ReactNode[] = []
  if (due.length === 0) parts.push('Nothing is due from it.')
  else if (share !== null) {
    parts.push(
      <>
        {shareText(share)} of about <Money cents={payCents!} /> leaves for bills.
      </>,
    )
  }
  if (onCardsCents > 0) {
    parts.push(
      <>
        <Money cents={onCardsCents} precision="cents" /> more goes on cards.
      </>,
    )
  }
  // The weeks end before this paycheck does, so later bills are not in it.
  if (payday && !whole) parts.push(`Counted through ${until}.`)
  return parts.map((part, index) => (
    <span key={index}>
      {index > 0 && ' '}
      {part}
    </span>
  ))
}

/** The day it is due, and what else there is to know of it. */
function detailOf({ overdue, event, cardName }: Due, on: string): string {
  if (overdue) return 'Overdue'
  if (event) return `${on}. ${setAsideText(event)}`
  return cardName ? `${on}, on ${cardName}` : on
}

function DueRow({ due, today }: { due: Due; today: string }) {
  const { settings } = useApp()
  const { name, kind, cents, overdue, event, date } = due
  const words = (
    <>
      <span>
        <i className={`hz-swatch hz-${DUE_TONE[kind]}`} aria-hidden="true" />
        {name}{' '}
        <small className={overdue ? 'hz-tone-owe' : undefined}>
          {detailOf(due, shortDate(date, settings.locale))}
        </small>
      </span>
      {cents ? <Money cents={cents} precision={event ? 'whole' : 'cents'} /> : null}
    </>
  )
  const to = event ? eventLink(event, today) : duePath(due)
  return <li>{to ? <Link to={to}>{words}</Link> : <div>{words}</div>}</li>
}
