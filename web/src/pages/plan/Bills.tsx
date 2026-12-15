// The bills on Bills and subscriptions: each bill that is not a subscription,
// soonest due first as the server sends them, with how often it comes, when
// it is due and what it costs. A row opens its form, and Add a bill starts
// one. Subscriptions have their own part of the page (subscriptions/).

import type { Bill, Bills } from '../../api/client'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { BILL_CADENCES, billStatus } from './text'

function BillRow({ bill, onEdit }: { bill: Bill; onEdit: () => void }) {
  const { settings } = useApp()
  const status = billStatus(bill, settings.locale)
  return (
    <button type="button" className="list-row" onClick={onEdit}>
      <span className="grow stack-sm" style={{ gap: 0, textAlign: 'left' }}>
        <span style={{ fontWeight: 500 }}>{bill.name}</span>
        <span className="small muted">
          {BILL_CADENCES[bill.cadence]}
          {bill.autopay ? ', autopay' : ''}
        </span>
      </span>
      <span className="stack-sm" style={{ gap: 0, textAlign: 'right' }}>
        <Money cents={bill.amountCents} precision="cents" />
        <span className={`small ${status.tone || 'muted'}`}>{status.text}</span>
      </span>
    </button>
  )
}

export function BillList({
  totals,
  onOpen,
  onAdd,
}: {
  totals: Bills
  onOpen: (bill: Bill) => void
  onAdd: () => void
}) {
  const bills = totals.bills.filter((bill) => bill.kind !== 'subscription')
  // The server's totals, so this figure always agrees with Spending's card.
  const billsMonthlyCents = totals.monthlyCents - totals.subscriptionsMonthlyCents
  return (
    <Card static="list" label="Bills" className="stack-sm">
      <div className="row-between wrap">
        <div>
          <h2>Bills</h2>
          {totals.monthlyCents > 0 && (
            <span className="small muted">
              About <Money cents={billsMonthlyCents} /> a month,{' '}
              <Money cents={totals.monthlyCents} /> with subscriptions
            </span>
          )}
        </div>
        <button type="button" className="btn primary" onClick={onAdd}>
          Add a bill
        </button>
      </div>
      {bills.length === 0 && (
        <p className="empty">No bills yet. Add one, or track one found below.</p>
      )}
      {bills.map((bill) => (
        <BillRow key={bill.id} bill={bill} onEdit={() => onOpen(bill)} />
      ))}
    </Card>
  )
}
