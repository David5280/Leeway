// Bills and subscriptions: what is due and when, and repeating charges found
// in history, each tracked as a bill or a subscription in one tap
// (FoundCharges.tsx).
// "/spending/bills?bill=<id>" opens straight onto that bill, which is how Coming
// up's rows get here.

import { Card } from '../../components/design/Card'
import type { Bill } from '../../api/client'
import { useAction } from '../../api/hooks'
import { LoadingOrError } from '../../components/ui'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { billFields } from './BillForm'
import { BillEditor, useBillEditing } from './BillEditor'
import { BILL_CADENCES, billStatus } from './text'
import { CardPayments } from './CardPayments'
import { FoundCharges } from './FoundCharges'
import { ShareDetailsPrompt } from '../../components/bank/ShareDetailsPrompt'
import { Money } from '../../components/design/Money'

function BillRow({ bill, onEdit }: { bill: Bill; onEdit: () => void }) {
  const { settings } = useApp()
  const status = billStatus(bill, settings.locale)
  return (
    <button type="button" className="list-row" onClick={onEdit}>
      <span className="grow stack-sm" style={{ gap: 0, textAlign: 'left' }}>
        <span style={{ fontWeight: 500 }}>{bill.name}</span>
        <span className="small muted">
          {BILL_CADENCES[bill.cadence]}
          {bill.kind === 'subscription' ? ' subscription' : ''}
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

export function BillsSection() {
  const { settings } = useApp()
  const bills = useAction('list_bills')
  const categories = useAction('list_categories')
  const today = isoDaysAgo(0, settings.timeZone)
  const { editing, open, close } = useBillEditing(bills.data?.bills, today)

  if (!bills.data || !categories.data) {
    const error = bills.error ?? categories.error
    return <LoadingOrError error={error} />
  }
  const { monthlyCents, subscriptionsMonthlyCents } = bills.data
  return (
    <>
      {editing && (
        <BillEditor
          // A new key resets the form when a different bill is opened.
          key={editing.bill?.id ?? editing.initial.name}
          editing={editing}
          categories={categories.data}
          onClose={close}
        />
      )}

      <Card static="list" label="Bills and subscriptions" className="stack-sm">
        <div className="row-between wrap">
          <div>
            <h2>Bills and subscriptions</h2>
            {monthlyCents > 0 && (
              <span className="small muted">
                About <Money cents={monthlyCents} /> a month, with{' '}
                <Money cents={subscriptionsMonthlyCents} /> in subscriptions
              </span>
            )}
          </div>
          <button
            type="button"
            className="btn primary"
            onClick={() => open({ initial: billFields({}, today) })}
          >
            Add a bill
          </button>
        </div>
        {bills.data.bills.length === 0 && (
          <p className="empty">No bills yet. Add one, or track one found below.</p>
        )}
        {bills.data.bills.map((bill) => (
          <BillRow
            key={bill.id}
            bill={bill}
            onEdit={() => open({ bill, initial: billFields(bill, today) })}
          />
        ))}
      </Card>

      <CardPayments payments={bills.data.cardPayments} today={today} />
      <ShareDetailsPrompt detail="liabilities" />

      <FoundCharges />
    </>
  )
}
