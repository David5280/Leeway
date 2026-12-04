// The bills still to pay before the period ends, soonest first, and what
// they come to: money already spoken for. A bill due more than once by then
// (weekly) says how many times. Each opens in Bills. With none left, it says
// so, so the forecast above has nothing hiding behind it.

import { Link } from 'react-router-dom'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { relativeDay, shortDate } from '../../lib/format'
import { paths } from '../../routes'
import type { BillDue } from './forecast'

export function BillsAhead({ dues, end }: { dues: BillDue[]; end: string }) {
  const { settings } = useApp()
  const today = isoDaysAgo(0, settings.timeZone)
  const total = dues.reduce((sum, due) => sum + due.cents, 0)
  const count = dues.reduce((sum, due) => sum + due.dates.length, 0)
  return (
    <Card static="list" label="Bills before the period ends" className="stack-sm">
      <SectionHead icon="receipt" title={`Bills by ${shortDate(end, settings.locale)}`} />
      {count === 0 ? (
        <p className="muted">No bill is left to pay before the period ends.</p>
      ) : (
        <p className="small muted">
          <Money cents={total} /> still to pay across {count} {count === 1 ? 'payment' : 'payments'}
          .
        </p>
      )}
      {dues.map(({ bill, dates, cents }) => (
        <Link key={bill.id} to={paths.bills(bill.id)} className="list-row clickrow">
          <span className="grow stack-sm sub-row-words">
            <span className="ellipsis sub-row-name">{bill.name}</span>
            <span className={`small ${bill.status === 'overdue' ? 'over' : 'muted'}`}>
              {bill.status === 'overdue' ? 'Overdue since ' : 'Due '}
              {relativeDay(bill.nextDueDate, today, settings.locale)}
              {dates.length > 1 && `, then ${dates.length - 1} more`}
            </span>
          </span>
          <Money cents={cents} precision="cents" />
        </Link>
      ))}
    </Card>
  )
}
