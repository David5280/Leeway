// A trip's answer, by where it stands: how long until it starts, what it has
// cost so far, or what it came to, with what is left of its budget said as a
// day's worth, since that is how a trip is spent.

import type { ReactNode } from 'react'
import { plural } from '../../../../server/src/lib/words'
import type { TripDetail } from '../../api/client'
import { Money } from '../../components/design/Money'
import { daysBetween } from '../../lib/dates'
import { tripName } from '../../lib/trips'

export function TripHeadline({ trip, today }: { trip: TripDetail; today: string }) {
  const { title, why } = ANSWERS[trip.status](trip, today)
  return (
    <header className="hz-headline">
      <h1>{title}</h1>
      <p className="hz-why">{why}</p>
    </header>
  )
}

interface Answer {
  title: ReactNode
  why: ReactNode
}

const ANSWERS: Record<TripDetail['status'], (trip: TripDetail, today: string) => Answer> = {
  upcoming: (trip, today) => ({
    title: (
      <>
        {tripName(trip)} starts in {plural(daysBetween(today, trip.startsOn), 'day')}
      </>
    ),
    why: (
      <>
        {trip.totalCents > 0 ? (
          <>
            <Strong cents={trip.totalCents} /> is paid already.{' '}
          </>
        ) : (
          'Nothing is paid yet. '
        )}
        {trip.budget ? (
          <LeftOver budget={trip.budget} />
        ) : (
          'Plan a budget below, and Leeway can save for it before it starts.'
        )}
      </>
    ),
  }),
  under_way: (trip, today) => {
    const daysLeft = daysBetween(today, trip.endsOn) + 1
    const { budget } = trip
    return {
      title: (
        <>
          {tripName(trip)} has cost <Cost trip={trip} /> so far
        </>
      ),
      why: (
        <>
          Day {trip.days - daysLeft + 1} of {trip.days}. {budget && <LeftOver budget={budget} />}
          {budget && budget.leftCents > 0 && (
            <>
              {' '}
              That is about <Strong cents={Math.round(budget.leftCents / daysLeft)} /> a day until
              it ends.
            </>
          )}
        </>
      ),
    }
  },
  past: (trip) => ({
    title: (
      <>
        {tripName(trip)} cost <Cost trip={trip} />
      </>
    ),
    why: (
      <>
        {trip.days > 1 && (
          <>
            That is <Strong cents={Math.round(trip.totalCents / trip.days)} /> a day for {trip.days}{' '}
            days.{' '}
          </>
        )}
        {trip.budget && <CameIn budget={trip.budget} />}
      </>
    ),
  }),
}

type Budget = NonNullable<TripDetail['budget']>

const Strong = ({ cents }: { cents: number }) => (
  <strong>
    <Money cents={cents} />
  </strong>
)

const Cost = ({ trip }: { trip: TripDetail }) => (
  <span className="hz-tone-owe">
    <Money cents={trip.totalCents} />
  </span>
)

/** What a budget still has, while a trip can spend it. */
function LeftOver({ budget: { leftCents, plannedCents } }: { budget: Budget }) {
  if (leftCents < 0) return <OverBy cents={-leftCents} />
  return (
    <>
      <Strong cents={leftCents} /> of the <Money cents={plannedCents} /> planned is left.
    </>
  )
}

/** How a finished trip came in against its budget. */
function CameIn({ budget: { leftCents } }: { budget: Budget }) {
  if (leftCents < 0) return <OverBy cents={-leftCents} />
  if (leftCents === 0) return <>Exactly what you planned.</>
  return (
    <>
      It came in{' '}
      <strong className="hz-tone-save">
        <Money cents={leftCents} /> under
      </strong>{' '}
      what you planned.
    </>
  )
}

const OverBy = ({ cents }: { cents: number }) => (
  <>
    That is{' '}
    <strong className="hz-tone-owe">
      <Money cents={cents} /> more
    </strong>{' '}
    than you planned.
  </>
)
