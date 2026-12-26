// Plan's one answer: what of this paycheck still has to go out, and what
// comes due first.

import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { linePrecision, shortWords, type TrackedSplit } from '../../pages/plan/payday/splitText'
import { paths } from '../../routes'
import { paycheckStanding, toGo } from './paycheck'

/** Without a pay schedule or enough spending to go by, there is no paycheck to plan. */
export function NoPlan() {
  return (
    <header className="hz-headline">
      <h1>Tell Leeway when you get paid</h1>
      <p className="hz-why">
        <Link to={paths.plan()}>Add your pay</Link> and every dollar of it gets a job here.
      </p>
    </header>
  )
}

export function PlanHeadline({ split }: { split: TrackedSplit }) {
  const { money, settings } = useApp()
  const { done, of, toGoCents, nextDue } = paycheckStanding(split)
  const payday = shortDate(split.nextPayday, settings.locale)
  return (
    <header className="hz-headline">
      <h1>
        {toGoCents > 0 ? (
          <>
            <span className="hz-tone-owe">
              <Money cents={toGoCents} />
            </span>{' '}
            of this paycheck still has to go out
          </>
        ) : (
          'Every dollar of this paycheck is where it should be'
        )}
      </h1>
      <p className="hz-why">
        {split.shortCents > 0 && <>{shortWords(split.shortCents, money)} </>}
        {of > 0 && (
          <>
            {done} of {of} steps are done.{' '}
          </>
        )}
        {nextDue && (
          <>
            Next due is {nextDue.label},{' '}
            <strong>
              <Money cents={toGo(nextDue)} precision={linePrecision(nextDue)} />
            </strong>{' '}
            by {shortDate(nextDue.dueDate!, settings.locale)}.
          </>
        )}
        {toGoCents === 0 && <>What is left to spend is yours until {payday}.</>}
      </p>
    </header>
  )
}
