// What was out of the ordinary lately: what the holidays cost beside as many
// usual days, category by category, what makes the next ones easy, and the
// one-off purchases. All of it is left out of what Leeway calls usual. Shows
// nothing when nothing was.

import type { UnusualSpending } from '../../../server/src/domain/unusualSpending'
import { useAction } from '../api/hooks'
import { Money } from '../components/design/Money'
import { SaveForHolidays } from '../components/SaveForHolidays'
import { useApp } from '../lib/app'
import { shortDate } from '../lib/format'
import { Legend, type LegendEntry } from './Legend'

const LEGEND: LegendEntry[] = [
  ['everyday', 'What is usual'],
  ['fun', 'The extra'],
]

type Holidays = NonNullable<UnusualSpending['holidays']>

export function Unusual() {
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
      {holidays?.over && <SaveForHolidays button="hz-button" hint="hz-hint" />}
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
