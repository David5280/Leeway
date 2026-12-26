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
import { shortDate } from '../../lib/format'
import { amountOf, wayOf, type Totals } from './months'

const MONTHS_A_YEAR = 12

export function ActivityHeadline({
  totals,
  about,
  couldGo,
  when,
}: {
  totals: Totals
  /** What the filters narrow to, as the end of a sentence; empty for everything. */
  about: string
  /** Whether it is money that could go elsewhere, so what it could grow to is worth saying. */
  couldGo: boolean
  /** The days looked at, as the end of a sentence: "since Nov 1". */
  when: string
}) {
  const way = wayOf(totals)
  const average = totals.averageMonth ? amountOf(totals.averageMonth, way) : 0
  if (!about) return <Everything totals={totals} when={when} />
  if (average <= 0) {
    const cents = amountOf(totals.total, way)
    return (
      <Answer
        title={
          totals.total.count === 0 ? (
            <>
              Nothing {about} {when}
            </>
          ) : (
            <>
              <Money cents={Math.abs(cents)} /> {cents < 0 ? 'back' : WAYS[way].past} {about} {when}
            </>
          )
        }
      >
        {totals.total.count > 0 && <>In {plural(totals.total.count, 'transaction')}. </>}
        {totals.total.count > 1 && <Biggest totals={totals} />}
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
      . {way === 'spent' && couldGo && <Instead monthlyCents={average} />}
      <InTheseDays totals={totals} when={when} />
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
function Everything({ totals, when }: { totals: Totals; when: string }) {
  const { total, averageMonth } = totals
  return (
    <Answer
      title={
        <>
          You spent{' '}
          <span className="hz-tone-owe">
            <Money cents={total.spentCents} />
          </span>{' '}
          {when}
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

/** What a search comes to in the days picked, beside its average month. */
function InTheseDays({ totals, when }: { totals: Totals; when: string }) {
  const { total } = totals
  if (total.count === 0) {
    return <>None {when}.</>
  }
  const way = wayOf(totals)
  return (
    <>
      <Money cents={amountOf(total, way)} /> {WAYS[way].past} {when}, in{' '}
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
