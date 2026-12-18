// Home's Paycheck by paycheck card: the six weeks ahead as the days before
// the next payday, then each paycheck, with a bar for what it brings against
// what is due before the next one, what is left, and the bills by name. A
// line on top names the tightest paycheck, and the next two weeks' bills and
// card payments follow by day (DueSoon.tsx). The whole card opens Bills and
// ahead, where each of the six weeks' bills and events are listed. Before pay
// is set up there is no payday to split at, so one calm line opens Your plan,
// where pay is added, instead.

import { Link } from 'react-router-dom'
import { useAction } from '../api/hooks'
import { Card } from '../components/design/Card'
import { Money } from '../components/design/Money'
import { SectionHead } from '../components/design/SectionHead'
import { LoadingOrError } from '../components/ui'
import { useApp } from '../lib/app'
import { shortDate } from '../lib/format'
import type { MoneyText } from '../lib/money'
import { paths } from '../routes'
import { DueSoon } from './DueSoon'
import { PaycheckBar } from './PaycheckBar'
import {
  barScale,
  dueCents,
  nextPayday,
  paycheckStretches,
  stretchesInsight,
  type Stretch,
} from './paychecks'

const NAME = 'Paycheck by paycheck'

/** Bills named on a row at most: the rest are counted. */
const NAMED = 2

export function ComingUpWidget() {
  const forecast = useAction('get_forecast')
  const { money, exact, settings } = useApp()
  if (!forecast.data) {
    return (
      <Card static="empty" label={NAME} className="stack-sm">
        <SectionHead icon="plan" title={NAME} />
        <LoadingOrError error={forecast.error} />
      </Card>
    )
  }
  const payday = nextPayday(forecast.data)
  if (payday === null) {
    return (
      <Link to={paths.plan()} className="home-calm-line small muted">
        Set up your pay to see each paycheck ahead
      </Link>
    )
  }
  const stretches = paycheckStretches(forecast.data)
  const scale = barScale(stretches)
  const day = (iso: string) => shortDate(iso, settings.locale)
  return (
    <Card to={paths.bills()} label={NAME} className="stack-sm">
      <SectionHead icon="plan" title={NAME} />
      <p className="small muted">{stretchesInsight(stretches, payday, { money, exact }, day)}</p>
      <span className="paycheck-rows">
        {stretches.map((one) => (
          <StretchRow key={one.payday ?? 'before'} stretch={one} scale={scale} />
        ))}
      </span>
      <DueSoon forecast={forecast.data} />
    </Card>
  )
}

/** One stretch: when, its bar, what is left (or due), then what is due by name. */
function StretchRow({ stretch, scale }: { stretch: Stretch; scale: number }) {
  const { settings, money, exact } = useApp()
  const when = stretch.payday ? shortDate(stretch.payday, settings.locale) : 'Now'
  const overdue = stretch.bills.filter((bill) => bill.overdue)
  return (
    <span className="paycheck-row">
      <span className="num small paycheck-when">{when}</span>
      <PaycheckBar stretch={stretch} scale={scale} />
      <Figure stretch={stretch} />
      <span className="small muted paycheck-detail ellipsis">
        {detailText(stretch, { money, exact })}
      </span>
      {/* A bill past its date with no payment found is the one problem here, so the one red. */}
      {overdue.length > 0 && (
        <span className="small over paycheck-detail">
          No payment found for {overdue.map((bill) => bill.name).join(', ')}
        </span>
      )}
    </span>
  )
}

/** What is left of a paycheck, red when it falls short; or, before payday, what is due. */
function Figure({ stretch }: { stretch: Stretch }) {
  const left = stretch.leftCents
  if (left === null) {
    return (
      <span className="paycheck-figure">
        <Money cents={dueCents(stretch)} precision="cents" className="strong" />
        <span className="small muted">due</span>
      </span>
    )
  }
  return (
    <span className="paycheck-figure">
      <Money cents={Math.abs(left)} tone={left < 0 ? 'problem' : 'in'} className="strong" />
      <span className="small muted">{left < 0 ? 'short' : 'left'}</span>
    </span>
  )
}

/**
 * What the bar shows, in words: "$2,000 in, $1,620 due: Rent, Phone and
 * events ahead", or "$40 due: Gym" before payday.
 */
function detailText(stretch: Stretch, { money, exact }: MoneyText): string {
  const named = stretch.bills.slice(0, NAMED).map((bill) => bill.name)
  const more = stretch.bills.length - named.length
  const what = [...named, ...(more > 0 ? [`${more} more`] : [])]
  if (stretch.setAsideCents > 0) what.push('events ahead')
  const due = what.length > 0 ? `${exact(dueCents(stretch))} due: ${listText(what)}` : 'nothing due'
  return stretch.payCents === null ? due : `${money(stretch.payCents)} in, ${due}`
}

/** "A", "A and B", or "A, B and C". */
function listText(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}
