// How things stand at the day or the age looked at along the picture.

import type { NetWorth } from '../../../../server/src/domain/netWorth'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { longDate } from '../../lib/format'
import { roughly } from '../roughly'
import { Figure, Standing } from '../Standing'
import { pointOn } from '../picture/days'
import type { Behind } from './behind'
import type { Future } from './future'

/** A day on the way here or an age on the way ahead; null for today. */
export type Looking = { part: 'behind'; day: number } | { part: 'ahead'; age: number } | null

export function WealthReadout({
  worth,
  behind,
  future,
  looking,
}: {
  worth: NetWorth
  behind: Behind | null
  future: Future | null
  looking: Looking
}) {
  if (looking?.part === 'ahead' && future) return <AtAge future={future} age={looking.age} />
  if (looking?.part === 'behind' && behind) return <OnDay behind={behind} day={looking.day} />
  return (
    <Standing
      title="Today"
      note={
        future
          ? 'Move along either picture to see any day or year.'
          : 'Move along the picture to see any day.'
      }
    >
      <Balance {...worth} />
    </Standing>
  )
}

function Balance({
  assetsCents,
  liabilitiesCents,
  netWorthCents,
}: Pick<NetWorth, 'assetsCents' | 'liabilitiesCents' | 'netWorthCents'>) {
  return (
    <>
      <Figure name="You own" cents={assetsCents} />
      <Figure name="You owe" cents={liabilitiesCents} tone="hz-tone-owe" />
      <Figure name="You’re worth" cents={netWorthCents} tone="hz-tone-save" />
    </>
  )
}

function OnDay({ behind, day }: { behind: Behind; day: number }) {
  const { settings } = useApp()
  const { points, estimatedBefore } = behind
  const point = points[pointOn(behind, day)]!
  const since = points.at(-1)!.netWorthCents - point.netWorthCents
  return (
    <Standing
      title={longDate(point.date, settings.locale)}
      note={
        <>
          {since === 0 ? (
            'The same as today.'
          ) : (
            <>
              Today it is <Money cents={Math.abs(since)} /> {since > 0 ? 'more' : 'less'}.
            </>
          )}
          {estimatedBefore && point.date < estimatedBefore && ' Worked out from your transactions.'}
        </>
      }
    >
      <Balance {...point} />
    </Standing>
  )
}

function AtAge({ future, age }: { future: Future; age: number }) {
  // An age past the one they stop at shows how things stand when they stop.
  const year = future.years.find((one) => one.age === age) ?? future.years.at(-1)!
  return (
    <Standing
      title={`At age ${year.age}`}
      note="Your savings in today’s dollars, from slow markets to strong ones. A range, never a promise."
    >
      <Figure name="Slow" cents={roughly(year.low)} />
      <Figure name="Middle" cents={roughly(year.mid)} tone="hz-tone-save" />
      <Figure name="Strong" cents={roughly(year.high)} />
    </Standing>
  )
}
