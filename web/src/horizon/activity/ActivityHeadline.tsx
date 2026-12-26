// Activity's one answer. With nothing searched for, what went out in the
// days picked. With a search or a filter, what that costs in an average month
// and a year, and what the same money could grow to by retirement instead:
// said once, as an estimate, and the choice left to the owner.

import type { ReactNode } from 'react'
import { savedBand } from '../../../../server/src/domain/retirement/projection'
import { plural } from '../../../../server/src/lib/words'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear, shortDate } from '../../lib/format'
import { monthPicked, type Range } from '../../pages/transactions/filters'
import { amountOf, wayOf, type Totals } from './months'

const MONTHS_A_YEAR = 12

/** The days looked at. */
export interface Days {
  range: Range
  /** The first of them; undefined for all of them. */
  start: string | undefined
}

export function ActivityHeadline({
  totals,
  about,
  days,
}: {
  totals: Totals
  /** What the filters narrow to, as the end of a sentence; empty for everything. */
  about: string
  days: Days
}) {
  const way = wayOf(totals)
  const average = totals.averageMonth ? amountOf(totals.averageMonth, way) : 0
  if (!about) return <Everything totals={totals} days={days} />
  if (average <= 0) {
    const cents = amountOf(totals.total, way)
    return (
      <Answer
        title={
          totals.total.count === 0 ? (
            <>Nothing found {about}</>
          ) : (
            <>
              <Money cents={Math.abs(cents)} /> {cents < 0 ? 'back' : WAYS[way].past} {about}
            </>
          )
        }
      >
        <InTheseDays totals={totals} days={days} />
      </Answer>
    )
  }
  return (
    <Answer
      title={
        <>
          {way === 'income' ? 'About ' : 'You spend about '}
          <span className={WAYS[way].tone}>
            <Money cents={average} />
          </span>{' '}
          a month {way === 'income' && 'comes in '}
          {about}
        </>
      }
    >
      That is{' '}
      <strong>
        <Money cents={average * MONTHS_A_YEAR} /> a year
      </strong>
      . {way === 'spent' && <Instead monthlyCents={average} />}
      <InTheseDays totals={totals} days={days} />
    </Answer>
  )
}

const WAYS = {
  spent: { past: 'spent', tone: 'hz-tone-owe' },
  income: { past: 'came in', tone: 'hz-tone-save' },
} as const

const Answer = ({ title, children }: { title: ReactNode; children: ReactNode }) => (
  <header className="hz-headline">
    <h1>{title}</h1>
    <p className="hz-why">{children}</p>
  </header>
)

/** With nothing narrowed: what went out in the days picked, against an average month. */
function Everything({ totals, days }: { totals: Totals; days: Days }) {
  const { total, averageMonth } = totals
  return (
    <Answer
      title={
        <>
          You spent{' '}
          <span className="hz-tone-owe">
            <Money cents={total.spentCents} />
          </span>{' '}
          <When days={days} />
        </>
      }
    >
      <Biggest totals={totals} />{' '}
      {averageMonth && (
        <>
          An average month is{' '}
          <strong>
            <Money cents={averageMonth.spentCents} />
          </strong>
          .
        </>
      )}
    </Answer>
  )
}

/** The days looked at, as the end of a sentence. */
function When({ days: { range, start } }: { days: Days }) {
  const { locale } = useApp().settings
  const month = monthPicked(range)
  if (month) return <>in {monthYear(month, locale)}</>
  if (range === '30') return <>in the last 30 days</>
  return start ? <>since {shortDate(start, locale)}</> : <>in all</>
}

/** What a search comes to in the days picked, beside its average month. */
function InTheseDays({ totals, days }: { totals: Totals; days: Days }) {
  const { total } = totals
  if (total.count === 0) {
    return (
      <>
        None <When days={days} />.
      </>
    )
  }
  const way = wayOf(totals)
  return (
    <>
      <Money cents={amountOf(total, way)} /> {WAYS[way].past} <When days={days} />, in{' '}
      {plural(total.count, 'transaction')}. {total.count > 1 && <Biggest totals={totals} />}
    </>
  )
}

function Biggest({ totals: { biggest } }: { totals: Totals }) {
  const { locale } = useApp().settings
  if (!biggest) return null
  return (
    <>
      The biggest was {biggest.displayName}, <Money cents={biggest.amountCents} /> on{' '}
      {shortDate(biggest.date, locale)}.
    </>
  )
}

/** What the same money each month could grow to by retirement; nothing until there is a birth year. */
function Instead({ monthlyCents }: { monthlyCents: number }) {
  const later = useAction('get_horizon').data?.later
  if (!later || later.monthsToGo <= 0) return null
  return (
    <>
      Invested instead, it could be about{' '}
      <strong className="hz-tone-save">
        <Money cents={savedBand(monthlyCents, later.monthsToGo, later).mid} />
      </strong>{' '}
      by {later.atAge}, in today’s money.{' '}
    </>
  )
}
