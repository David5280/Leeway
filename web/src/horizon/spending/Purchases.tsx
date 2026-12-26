// What was bought on the day looked at, or the latest purchases while that
// is today, whose own often take a day to come in from the bank.

import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import type { IsoDate } from '../../lib/dates'
import { dayLabel, shortDate } from '../../lib/format'
import { useDebounced } from '../../lib/useDebounced'
import { paths } from '../../routes'

/** Read at most, and listed at most: money in and transfers are read too, and left out. */
const READ = 24
const LISTED = 7

/** `day` is null for the latest ones since `since`. */
export function Purchases({ day, since }: { day: IsoDate | null; since: IsoDate }) {
  const { settings } = useApp()
  // Only a day the owner has stopped on is asked for, not each one passed on the way.
  const settled = useDebounced(day)
  const range = settled ? { start: settled, end: settled } : { start: since }
  const { data } = useAction('list_transactions', { ...range, limit: READ })
  const bought = (data?.transactions ?? []).filter((one) => one.amountCents > 0 && !one.transfer)
  return (
    <section className="hz-block" aria-labelledby="bought">
      <h2 id="bought">
        {settled ? `Bought ${dayLabel(settled, settings.locale)}` : 'Your latest purchases'}
      </h2>
      {data && bought.length === 0 && <p className="hz-hint">Nothing to show here.</p>}
      <ul className="hz-one-offs">
        {bought.slice(0, LISTED).map((one) => (
          <li key={one.id}>
            <span>
              {one.displayName} {!settled && <small>{shortDate(one.date, settings.locale)}</small>}
            </span>
            <strong>
              <Money cents={one.amountCents} precision="cents" />
            </strong>
          </li>
        ))}
      </ul>
      <Link to={paths.activity()} className="hz-link">
        See and search them all
      </Link>
    </section>
  )
}
