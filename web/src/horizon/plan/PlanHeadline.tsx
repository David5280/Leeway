// Plan's one answer: what of this paycheck still has to go out, and what
// comes due first.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { linePrecision, shortWords, type TrackedSplit } from '../../pages/plan/payday/splitText'
import { paycheckStanding, toGo } from './paycheck'
import { Answer } from '../PageAnswer'

/** Without a pay schedule or enough spending to go by, there is no paycheck to plan. */
export function NoPlan() {
  return (
    <Answer title="Tell Leeway when you get paid">
      Add your pay below, and every dollar of it gets a job here.
    </Answer>
  )
}

export function PlanHeadline({ split }: { split: TrackedSplit }) {
  const { money, settings } = useApp()
  const { done, of, toGoCents, nextDue } = paycheckStanding(split)
  const payday = shortDate(split.nextPayday, settings.locale)
  return (
    <Answer
      title={
        toGoCents > 0 ? (
          <>
            <span className="hz-tone-owe">
              <Money cents={toGoCents} />
            </span>{' '}
            of this paycheck still has to go out
          </>
        ) : (
          'Every dollar of this paycheck is where it should be'
        )
      }
    >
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
    </Answer>
  )
}
