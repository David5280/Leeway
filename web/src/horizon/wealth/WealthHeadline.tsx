// The page's answer: what the owner is worth, how a year has changed it and
// why, and what it is on its way to become.

import type { NetWorth } from '../../api/client'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { leftOutWords } from '../../lib/leftOutWords'
import { monthYear } from '../../lib/format'
import { About } from '../About'
import { Answer } from '../PageAnswer'
import { yearChange, type Behind, type YearChange } from './behind'
import type { Future } from './future'

export function WealthHeadline({
  worth: { netWorthCents, leftOut },
  behind,
  future,
  extraMonthlyCents,
}: {
  worth: NetWorth
  behind: Behind | null
  future: Future | null
  /** What the owner tries putting in on top of what goes in now. */
  extraMonthlyCents: number
}) {
  const change = behind && yearChange(behind)
  return (
    <Answer
      title={
        <>
          {netWorthCents < 0 ? (
            <>
              You owe <Money cents={-netWorthCents} /> more than you own
            </>
          ) : (
            <>
              You’re worth <Money cents={netWorthCents} />
            </>
          )}
          {change && <Since change={change} />}
        </>
      }
    >
      {change && <Why change={change} />}
      {future && <Later future={future} extraCents={extraMonthlyCents} />} {leftOutWords(leftOut)}
    </Answer>
  )
}

/** "$1,800 more than in Dec 2025". */
function Since({ change }: { change: YearChange }) {
  const { settings } = useApp()
  const since = monthYear(change.from.date, settings.locale)
  if (change.worthCents === 0) return <>, the same as in {since}</>
  const up = change.worthCents > 0
  return (
    <>
      ,{' '}
      <span className={up ? 'hz-tone-save' : 'hz-tone-owe'}>
        <Money cents={Math.abs(change.worthCents)} /> {up ? 'more' : 'less'}
      </span>{' '}
      than in {since}
    </>
  )
}

/** What the change is made of. */
function Why({ change: { ownedCents, owedCents } }: { change: YearChange }) {
  return (
    <>
      You own <Moved cents={ownedCents} /> and owe <Moved cents={owedCents} />.{' '}
    </>
  )
}

const Moved = ({ cents }: { cents: number }) =>
  cents === 0 ? (
    'the same'
  ) : (
    <>
      <Money cents={Math.abs(cents)} /> {cents > 0 ? 'more' : 'less'}
    </>
  )

/** Where the savings are heading: on their own, and with what the plan frees up. */
function Later({ future: { years }, extraCents }: { future: Future; extraCents: number }) {
  const { age, mid, alone } = years.at(-1)!
  return (
    <>
      {extraCents > 0 ? (
        <>
          With <Money cents={extraCents} /> more a month
        </>
      ) : (
        'Left to grow'
      )}
      , your savings could reach about{' '}
      <strong>
        <About cents={alone} />
      </strong>{' '}
      by age {age}
      {mid > alone && (
        <>
          , or{' '}
          <strong>
            <About cents={mid} />
          </strong>{' '}
          if your free money joins them once your list is done
        </>
      )}
      .
    </>
  )
}
