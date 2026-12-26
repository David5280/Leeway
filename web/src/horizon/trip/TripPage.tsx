// One trip in the new look: when it starts and what is paid already, what a
// day of it still has to spend, or what it came to, with each part as a bar
// against what was planned for it. A trip still ahead can have its budget
// planned or changed here, and every transaction in it is below.

import { useParams } from 'react-router-dom'
import type { TripDetail } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { Shell } from '../../components/Shell'
import { useApp } from '../../lib/app'
import { dayRange } from '../../lib/calendar'
import { isoDaysAgo } from '../../lib/dates'
import { PlanBudget } from '../../pages/trips/PlanBudget'
import { TripTransactions } from '../../pages/trips/TripTransactions'
import { paths } from '../../routes'
import { Back } from '../Back'
import { Cards } from '../Cards'
import '../horizon.css'
import { Problem } from '../Page'
import { PartBars } from './PartBars'
import './trip.css'
import { TripHeadline } from './TripHeadline'

export function TripPage() {
  const { start = '', end = '' } = useParams()
  const { data, error } = useAction('get_trip', { startsOn: start, endsOn: end })
  return (
    <Shell>
      <div className="hz">
        <Back to={paths.plan()} label="Plan" />
        {data && <OneTrip trip={data} />}
        {error && !data && <Problem>Leeway couldn’t read this trip. {error.message}</Problem>}
      </div>
      {data && (
        <Cards title="What it is made of">
          {data.status === 'upcoming' && <PlanBudget trip={data} />}
          <TripTransactions trip={data} />
        </Cards>
      )}
    </Shell>
  )
}

function OneTrip({ trip }: { trip: TripDetail }) {
  const { settings } = useApp()
  const { budget } = trip
  return (
    <div className="hz-view">
      <div className="hz-lead">
        <TripHeadline trip={trip} today={isoDaysAgo(0, settings.timeZone)} />
        <p className="hz-hint">
          {dayRange(trip, settings.locale)}.
          {/* A run of travel spending has no days of its own to book ahead of. */}
          {trip.source !== 'spending' && ' Counts travel booked in the two months before, too.'}
        </p>
      </div>
      <section className="hz-trip-parts" aria-labelledby="parts">
        <h2 id="parts">Where it goes</h2>
        <PartBars trip={trip} />
        {budget && (
          <p className="hz-hint">
            The mark is what you planned, <Money cents={budget.plannedCents} /> in all.
          </p>
        )}
      </section>
    </div>
  )
}
