// The bills still to pay before the period ends, soonest first, and what
// they come to: money already spoken for. Each opens in Bills. With none
// left, it says so, so the forecast above has nothing hiding behind it.

import { Link } from 'react-router-dom'
import type { Bill } from '../../api/client'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { relativeDay, shortDate } from '../../lib/format'
import { paths } from '../../routes'

export function BillsAhead({ bills, end }: { bills: Bill[]; end: string }) {
  const { settings } = useApp()
  const today = isoDaysAgo(0, settings.timeZone)
  const total = bills.reduce((sum, bill) => sum + bill.amountCents, 0)
  return (
    <Card static="list" label="Bills before the period ends" className="stack-sm">
      <SectionHead icon="receipt" title={`Bills by ${shortDate(end, settings.locale)}`} />
      {bills.length === 0 ? (
        <p className="muted">Every bill due this period is paid.</p>
      ) : (
        <p className="small muted">
          <Money cents={total} /> still to pay across {bills.length}{' '}
          {bills.length === 1 ? 'bill' : 'bills'}.
        </p>
      )}
      {bills.map((bill) => (
        <Link key={bill.id} to={paths.bills(bill.id)} className="list-row clickrow">
          <span className="grow stack-sm sub-row-words">
            <span className="ellipsis sub-row-name">{bill.name}</span>
            <span className={`small ${bill.status === 'overdue' ? 'over' : 'muted'}`}>
              {bill.status === 'overdue' ? 'Overdue since ' : 'Due '}
              {relativeDay(bill.nextDueDate, today, settings.locale)}
            </span>
          </span>
          <Money cents={bill.amountCents} precision="cents" />
        </Link>
      ))}
    </Card>
  )
}
