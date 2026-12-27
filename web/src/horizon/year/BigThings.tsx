// The big things a year paid for: a stem for each on the day it came, as tall
// as it cost, so it is plain that some big thing comes most months. Moving
// along them reads each one out, and the biggest are named beside it.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { merchantActivityPath } from '../../lib/transactions'
import { Scrubber } from '../picture/Scrubber'
import { PARTS, useArrival } from '../useArrival'
import { biggest, monthsWithOne, nearestTo, type BigThing, type BigThingsData } from './bigStems'
import { Stems } from './Stems'

const HEIGHT = 190
/** One alone makes no picture of a year. */
const LEAST = 2

export function BigThings({ year }: { year: number }) {
  const { data } = useAction('get_big_things', { year })
  if (!data || data.things.length < LEAST) return null
  // Another year starts with nothing picked.
  return <Year key={year} year={year} data={data} />
}

function Year({ year, data }: { year: number; data: BigThingsData }) {
  const { settings } = useApp()
  const { things, totalCents, leastCents } = data
  const [picked, setPicked] = useState<number | null>(null)
  const arrival = useArrival(PARTS.bigThings)
  const one = picked === null ? null : things[picked]!
  return (
    <section className="hz-wide hz-covered hz-arrive" ref={arrival} aria-labelledby="big-things">
      <div>
        <h2 id="big-things">
          <Money cents={totalCents} /> went on {things.length} big things
        </h2>
        <p aria-live="polite">
          {one ? <About thing={one} totalCents={totalCents} /> : <Summary data={data} />}
        </p>
        <Scrubber
          label="The big thing to look at"
          valueText={`${things[picked ?? 0]!.name}, ${shortDate(things[picked ?? 0]!.date, settings.locale)}`}
          value={picked ?? 0}
          most={things.length - 1}
          height={HEIGHT}
          valueAt={(x, width) => nearestTo(things, year, x, width)}
          onChange={setPicked}
        >
          {(width) => (
            <Stems year={year} things={things} picked={picked} width={width} height={HEIGHT} />
          )}
        </Scrubber>
        <p className="hz-hint">
          Each cost <Money cents={leastCents} /> or more. Bills are left out.
        </p>
      </div>
      <Biggest things={biggest(things)} />
    </section>
  )
}

function Summary({ data: { things, aMonthCents } }: { data: BigThingsData }) {
  const months = monthsWithOne(things)
  return (
    <>
      They came in {months === 1 ? 'one month' : `${months} different months`}
      {aMonthCents !== null && (
        <>
          , about{' '}
          <strong>
            <Money cents={aMonthCents} />
          </strong>{' '}
          a month to leave room for
        </>
      )}
      .
    </>
  )
}

function About({ thing, totalCents }: { thing: BigThing; totalCents: number }) {
  const { settings } = useApp()
  const share = Math.round((thing.amountCents / totalCents) * 100)
  return (
    <>
      <strong>{shortDate(thing.date, settings.locale)}:</strong> <Money cents={thing.amountCents} />{' '}
      at {thing.name}, {share}% of them all.
    </>
  )
}

/** The biggest, each a bar against the first, opening everything from the same place. */
function Biggest({ things }: { things: BigThing[] }) {
  const { settings } = useApp()
  return (
    <ul className="hz-arrivals" aria-label="The biggest">
      {things.map(({ id, accountId, name, date, amountCents }) => (
        <li key={id}>
          <Link to={merchantActivityPath(accountId, { id, merchant: name })}>
            <span>
              {name} <small>{shortDate(date, settings.locale)}</small>
            </span>
            <strong>
              <Money cents={amountCents} />
            </strong>
            <span
              className="hz-bar hz-everyday"
              style={{ width: `${(amountCents / things[0]!.amountCents) * 100}%` }}
              aria-hidden="true"
            />
          </Link>
        </li>
      ))}
    </ul>
  )
}
