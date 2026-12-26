// What was out of the ordinary lately: what the holidays cost beside as many
// usual days, category by category, what makes the next ones easy, and the
// one-off purchases. All of it is left out of what Leeway calls usual. Shows
// nothing when nothing was.

import { Link } from 'react-router-dom'
import type { UnusualSpending } from '../../../server/src/domain/unusualSpending'
import { useAction } from '../api/hooks'
import { Money } from '../components/design/Money'
import { useApp } from '../lib/app'
import { saveForPath } from '../lib/calendar'
import { periodWord, shortDate } from '../lib/format'
import { Legend, type LegendEntry } from './Legend'

const LEGEND: LegendEntry[] = [
  ['everyday', 'What is usual'],
  ['fun', 'The extra'],
]

type Holidays = NonNullable<UnusualSpending['holidays']>

export function Unusual({ today }: { today: string }) {
  const { data } = useAction('get_unusual_spending')
  if (!data || (!data.holidays && data.oneOffs.length === 0)) return null
  const { holidays, oneOffs } = data
  return (
    <section className="hz-block" aria-labelledby="unusual">
      <h2 id="unusual">
        {holidays ? <HolidayTitle holidays={holidays} /> : 'Not your usual spending'}
      </h2>
      {holidays && <Legend entries={LEGEND} />}
      {holidays && <HolidayBars holidays={holidays} />}
      {holidays && <NextOnes holidays={holidays} today={today} />}
      {oneOffs.length > 0 && <OneOffs oneOffs={oneOffs} />}
    </section>
  )
}

const HolidayTitle = ({ holidays: { over, extraCents } }: { holidays: Holidays }) => (
  <>
    The holidays {over ? 'cost' : 'have cost you'} about{' '}
    <span className="hz-tone-fun">
      <Money cents={extraCents} />
    </span>{' '}
    more than usual{over ? '' : ' so far'}
  </>
)

/** Each category's spending on one scale: what is usual for it, then the holidays' part on top. */
function HolidayBars({ holidays: { categories } }: { holidays: Holidays }) {
  const most = Math.max(...categories.map((one) => one.spentCents))
  const width = (cents: number) => `${(Math.max(0, cents) / most) * 100}%`
  return (
    <ul className="hz-bars">
      {categories.map(({ categoryId, name, spentCents, usualCents, extraCents }) => (
        <li key={categoryId}>
          <span>{name}</span>
          <span className="hz-bar-parts" aria-hidden="true">
            <span className="hz-bar hz-everyday" style={{ width: width(usualCents) }} />
            <span
              className="hz-bar hz-fun"
              style={{ width: width(Math.min(extraCents, spentCents)) }}
            />
          </span>
          <strong>
            <Money cents={extraCents} sign="change" />
          </strong>
        </li>
      ))}
    </ul>
  )
}

/** What a little from each paycheck makes of the next holidays, with a way to start. */
function NextOnes({
  holidays: { next, extraCents },
  today,
}: {
  holidays: Holidays
  today: string
}) {
  const { settings } = useApp()
  const each = periodWord(settings.period.kind)
  const path = saveForPath({ kind: 'holiday', date: next.start, suggestedCents: extraCents }, today)
  return (
    <>
      <p>
        Put away{' '}
        <strong>
          <Money cents={next.perPeriodCents} /> a {each}
        </strong>{' '}
        and the next ones are paid for before they start.
      </p>
      <Link to={path} className="hz-link">
        Save for them
      </Link>
    </>
  )
}

/** The big purchases, so it is plain which ones never count as usual. */
function OneOffs({ oneOffs }: { oneOffs: UnusualSpending['oneOffs'] }) {
  const { settings } = useApp()
  return (
    <>
      <p className="hz-hint">One-off purchases, left out of what is usual for you:</p>
      <ul className="hz-one-offs">
        {oneOffs.map(({ name, date, amountCents }) => (
          <li key={`${name}-${date}-${amountCents}`}>
            <span>
              {name} <small>{shortDate(date, settings.locale)}</small>
            </span>
            <strong>
              <Money cents={amountCents} />
            </strong>
          </li>
        ))}
      </ul>
    </>
  )
}
