// What each month left after spending: a bar to the right of the line for
// money kept, to the left for more out than in. The habit every other figure
// on the page grows from.

import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { flowsFrom, type FlowMonth, type Flows } from '../../lib/flows'
import { monthYear } from '../../lib/format'
import { paths } from '../../routes'

const MONTHS = 6

export function KeptMonths() {
  const { data } = useAction('get_monthly_totals', { months: MONTHS })
  const flows = data && flowsFrom(data)
  if (!flows || flows.months.length === 0) return null
  const most = Math.max(1, ...flows.months.map((month) => Math.abs(month.keptCents)))
  return (
    <section className="hz-block" aria-labelledby="kept">
      <h2 id="kept">What each month left you</h2>
      <p className="hz-hint">
        <Usual usual={flows.usual} />
      </p>
      <ul className="hz-kept">
        {flows.months.map((month) => (
          <Month key={month.start} month={month} most={most} />
        ))}
      </ul>
      <Link to={paths.year()} className="hz-link">
        See where the whole year went
      </Link>
    </section>
  )
}

function Usual({ usual }: { usual: Flows['usual'] }) {
  if (!usual) return 'Money in, less money out.'
  const { payCents, spentCents, keptCents } = usual
  return (
    <>
      A usual month brings in <Money cents={payCents} /> and spends <Money cents={spentCents} />,{' '}
      {keptCents < 0 ? (
        <>
          so it runs <Money cents={-keptCents} /> short.
        </>
      ) : (
        <>
          so it leaves <Money cents={keptCents} />.
        </>
      )}
    </>
  )
}

function Month({ month, most }: { month: FlowMonth; most: number }) {
  const { settings } = useApp()
  const kept = month.keptCents >= 0
  const width = `${(Math.abs(month.keptCents) / most) * 50}%`
  return (
    <li className={kept ? 'hz-save' : 'hz-owe'}>
      <span>
        {monthYear(month.start, settings.locale)}
        {month.current && <small> so far</small>}
      </span>
      <span className="hz-kept-line">
        <span className="hz-bar" style={{ width, [kept ? 'left' : 'right']: '50%' }} />
      </span>
      <strong>
        <Money cents={month.keptCents} />
      </strong>
    </li>
  )
}
