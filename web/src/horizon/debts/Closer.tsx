// "What would bring it closer": the owner's own spending, with the few changes
// that would move their debt free date the most. Each says what it does on its
// own; picking several adds them up. Only a look: nothing here is saved.

import { monthsWith } from '../../../../server/src/domain/horizon/changedMonth'
import { Fragment, useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { joint, plural } from '../../../../server/src/lib/words'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import type { Horizon } from '../outcome'
import { Legend } from '../Legend'
import { PARTS, useArrival } from '../useArrival'
import { closerWith, leversOf, type Closer as Moved, type Lever } from './levers'
import { TwoWays, type Way } from './TwoWays'

export function Closer({ horizon }: { horizon: Horizon }) {
  const lately = useAction('get_spending_lately').data
  const fees = useAction('get_avoidable_fees').data
  const title = useId()
  const [picked, setPicked] = useState<string[]>([])
  const arrival = useArrival(PARTS.closer)
  const ahead = horizon.ahead!
  const levers = useMemo(() => leversOf(ahead, { lately, fees }), [ahead, lately, fees])
  if (levers.length === 0) return null
  const toggle = (id: string) =>
    setPicked(picked.includes(id) ? picked.filter((one) => one !== id) : [...picked, id])
  return (
    <section className="hz-wide hz-lately hz-arrive" ref={arrival} aria-labelledby={title}>
      <div>
        <h2 id={title}>What would bring it closer</h2>
        <p className="hz-hint">From how you spend now, biggest first. Pick any to add them up.</p>
        <ul className="hz-tries hz-closer">
          {levers.map((lever) => (
            <li key={lever.id}>
              <button
                type="button"
                className="hz-job"
                aria-pressed={picked.includes(lever.id)}
                onClick={() => toggle(lever.id)}
              >
                <span className="hz-job-name">{lever.name}</span>
                <span className="hz-job-state">
                  <Money cents={lever.cents} /> a month,{' '}
                  <SoonerWords closer={closerWith(ahead, lever.cents)} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Together horizon={horizon} levers={levers} picked={picked} />
    </section>
  )
}

/** "4 months sooner, saves $310". */
function SoonerWords({ closer: { goneIn, monthsSooner, savedCents } }: { closer: Moved }) {
  if (monthsSooner === null) {
    return goneIn === null ? 'not enough on its own' : 'enough to get there'
  }
  return (
    <>
      {monthsSooner > 0 ? `${plural(monthsSooner, 'month')} sooner` : 'same month'}, saves{' '}
      <Money cents={savedCents!} />
    </>
  )
}

/** What is owed as things are, beside what is owed with the changes picked, or with every one while none is. */
function Together({
  horizon,
  levers,
  picked,
}: {
  horizon: Horizon
  levers: Lever[]
  picked: string[]
}) {
  const ahead = horizon.ahead!
  const chosen = picked.length === 0 ? levers : levers.filter(({ id }) => picked.includes(id))
  const cents = chosen.reduce((sum, lever) => sum + lever.cents, 0)
  const { savedCents } = closerWith(ahead, cents)
  const ways: Way[] = [
    { name: asNowWords(ahead), tone: 'owe', months: monthsWith(ahead, 0) },
    {
      name: togetherWords(chosen.length, picked.length),
      tone: 'save',
      months: monthsWith(ahead, cents),
    },
  ]
  return (
    <div>
      <Legend entries={ways.map(({ tone, name }) => [tone, name])} />
      <TwoWays
        today={horizon.today}
        ways={ways}
        owedCents={ahead.plan.owedByMonth[0]!}
        paysToday={ahead.choice.toCardsCents > 0}
      />
      <p aria-live="polite">
        That frees{' '}
        <strong className="hz-tone-save">
          <Money cents={cents} /> a month
        </strong>
        {savedCents !== null && (
          <>
            {' '}
            and saves <Money cents={savedCents} /> of interest
          </>
        )}
        . <Behind levers={chosen} />
      </p>
    </div>
  )
}

/** The pages behind the changes shown: "See where it comes from: Eating out and Clothing." */
function Behind({ levers }: { levers: Lever[] }) {
  const pages = levers.flatMap(({ see }) => see ?? [])
  if (pages.length === 0) return null
  return (
    <>
      See where it comes from:{' '}
      {pages.map(({ to, name }, i) => (
        <Fragment key={to}>
          {joint(i, pages.length)}
          <Link to={to}>{name}</Link>
        </Fragment>
      ))}
      .
    </>
  )
}

const asNowWords = ({ usual }: NonNullable<Horizon['ahead']>) =>
  usual ? 'As you spend now' : 'On your plan'

/** Which changes the second line holds. */
function togetherWords(count: number, picked: number): string {
  if (picked > 0) return `With the ${picked === 1 ? 'one' : picked} you picked`
  return count === 1 ? 'With it' : `With all ${count}`
}
