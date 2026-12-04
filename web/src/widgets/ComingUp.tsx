// Home's Paycheck by paycheck card: the six weeks ahead as the days before
// the next payday, then each paycheck, with a bar for what it brings against
// what is due before the next one, what is left, and the bills by name. A
// line on top names the tightest paycheck. The whole card opens Six weeks
// ahead, where each week's bills and events are listed. Before pay is set up
// there is no paycheck to split, so one calm line opens Your pay instead.

import { Link } from 'react-router-dom'
import { useAction } from '../api/hooks'
import { Card } from '../components/design/Card'
import { Money } from '../components/design/Money'
import { SectionHead } from '../components/design/SectionHead'
import { LoadingOrError } from '../components/ui'
import { useApp } from '../lib/app'
import { shortDate } from '../lib/format'
import { paths } from '../routes'
import { PaycheckBar } from './PaycheckBar'
import { barScale, dueCents, paycheckStretches, stretchesInsight, type Stretch } from './paychecks'

const NAME = 'Paycheck by paycheck'

/** Bills named on a row at most: the rest are counted. */
const NAMED = 2

export function ComingUpWidget() {
  const forecast = useAction('get_forecast')
  const { money, settings } = useApp()
  if (!forecast.data) {
    return (
      <Card static="empty" label={NAME} className="stack-sm">
        <SectionHead icon="plan" title={NAME} />
        <LoadingOrError error={forecast.error} />
      </Card>
    )
  }
  const stretches = paycheckStretches(forecast.data)
  if (stretches.length === 0) {
    return (
      <Link to={paths.pay()} className="home-calm-line small muted">
        Set up your pay to see each paycheck ahead
      </Link>
    )
  }
  const scale = barScale(stretches)
  const day = (iso: string) => shortDate(iso, settings.locale)
  return (
    <Card to={paths.sixWeeks()} label={NAME} className="stack-sm">
      <SectionHead icon="plan" title={NAME} />
      <p className="small muted">{stretchesInsight(stretches, money, day)}</p>
      <span className="paycheck-rows">
        {stretches.map((one) => (
          <StretchRow key={one.payday ?? 'before'} stretch={one} scale={scale} />
        ))}
      </span>
    </Card>
  )
}

/** One stretch: when, its bar, what is left (or due), then what is due by name. */
function StretchRow({ stretch, scale }: { stretch: Stretch; scale: number }) {
  const { settings } = useApp()
  const when = stretch.payday ? shortDate(stretch.payday, settings.locale) : 'Now'
  const overdue = stretch.bills.filter((bill) => bill.overdue)
  return (
    <span className="paycheck-row">
      <span className="num small paycheck-when">{when}</span>
      <PaycheckBar stretch={stretch} scale={scale} />
      <Figure stretch={stretch} />
      <span className="small muted paycheck-detail ellipsis">{detailText(stretch)}</span>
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
        <Money cents={dueCents(stretch)} className="strong" />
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

/** "Rent, Phone and 2 more due", or "No bills due" when the stretch has none. */
function detailText(stretch: Stretch): string {
  const { bills } = stretch
  const named = bills.slice(0, NAMED).map((bill) => bill.name)
  const more = bills.length - named.length
  const list = more > 0 ? `${named.join(', ')} and ${more} more` : named.join(' and ')
  const due = bills.length > 0 ? `${list} due` : 'No bills due'
  const setAside = stretch.setAsideCents > 0 ? ', plus events to set aside for' : ''
  return `${due}${setAside}`
}
