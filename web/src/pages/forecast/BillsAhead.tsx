// The bills and card payments still to pay before payday, soonest first, and
// what they come to: money already spoken for. The same list safe to spend
// takes away on Home and Plan (the server's cash flow billsDue), so the total
// here never differs from theirs. A bill opens in Bills, a payment its card.
// With none left, it says so, so the forecast above has nothing hiding behind it.

import { Link } from 'react-router-dom'
import type { CashFlow } from '../../api/client'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { useApp } from '../../lib/app'
import { dueKey, duePath, dueWords } from '../../lib/billsDue'
import { relativeDay, shortDate } from '../../lib/format'

export function BillsAhead({ flow }: { flow: CashFlow }) {
  const { settings } = useApp()
  const dues = flow.billsDue
  const count = dues.length
  return (
    <Card static="list" label="Due before payday" className="stack-sm">
      <SectionHead
        icon="receipt"
        title={`Due by payday, ${shortDate(flow.nextPayday, settings.locale)}`}
      />
      {count === 0 ? (
        <p className="muted">Nothing is left to pay before payday.</p>
      ) : (
        <p className="small muted">
          <Money cents={flow.billsDueCents} precision="cents" /> in {dueWords(dues)} still to pay
          across {count} {count === 1 ? 'payment' : 'payments'}.
        </p>
      )}
      {dues.map((due) => (
        <Link key={dueKey(due)} to={duePath(due)} className="list-row clickrow">
          <span className="grow stack-sm sub-row-words">
            <span className="ellipsis sub-row-name">{due.name}</span>
            <span className={`small ${due.overdue ? 'over' : 'muted'}`}>
              {due.overdue ? 'Overdue since ' : 'Due '}
              {relativeDay(due.dueDate, flow.today, settings.locale)}
            </span>
          </span>
          <Money cents={due.amountCents} precision="cents" />
        </Link>
      ))}
    </Card>
  )
}
