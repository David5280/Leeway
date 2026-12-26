// Bills that have had their last payment: out of every figure, and kept here
// to look back on, start again or delete.

import type { Bill } from '../../api/client'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear } from '../../lib/format'

export function EndedBills({ bills, onOpen }: { bills: Bill[]; onOpen: (bill: Bill) => void }) {
  const { settings } = useApp()
  if (bills.length === 0) return null
  return (
    <Card static="list" label="Finished" className="stack-sm">
      <h2>Finished</h2>
      {bills.map((bill) => (
        <button key={bill.id} type="button" className="list-row" onClick={() => onOpen(bill)}>
          <span className="grow stack-sm" style={{ gap: 0, textAlign: 'left' }}>
            <span>{bill.name}</span>
            <span className="small muted">
              Last payment {monthYear(bill.lastDueOn!, settings.locale)}
            </span>
          </span>
          <span className="stack-sm" style={{ gap: 0, textAlign: 'right' }}>
            <Money cents={bill.monthlyCents} />
            <span className="small good">a month, yours again</span>
          </span>
        </button>
      ))}
    </Card>
  )
}
