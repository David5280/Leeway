// Shown over an overdue bill's form: no payment was found for its due date,
// so its money is still held back from safe to spend. Mark paid closes it for
// a payment Leeway cannot see, like one sent to a person. A bill with no
// match text also says how Leeway finds the next one itself.

import type { Bill } from '../../api/client'
import { useActionMutation } from '../../api/hooks'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'

/**
 * How Leeway can spot a bill's next payment, for one with no match text: by
 * its category at its exact amount (billMatchSql.ts), or once given words or
 * a category. Nothing for a bill with match text.
 */
function findTip(bill: Bill): string {
  if (bill.matchPattern) return ''
  if (bill.categoryId) {
    return ' Leeway counts the next payment filed under its category at exactly this amount.'
  }
  return ' Add words to Match payments by below, or pick a category, and Leeway will spot the next payment itself.'
}

export function MarkPaid({ bill, onDone }: { bill: Bill; onDone: () => void }) {
  const { settings } = useApp()
  const mark = useActionMutation('mark_bill_paid')
  return (
    <div className="notice error stack-sm" role="group" aria-label="No payment found">
      <p>
        No payment found for the {shortDate(bill.nextDueDate, settings.locale)} due date, so it is
        still held back from safe to spend.{findTip(bill)}
      </p>
      <ErrorNote error={mark.error} />
      <div className="row wrap">
        <button
          type="button"
          className="btn primary"
          disabled={mark.isPending}
          onClick={() => mark.mutate({ id: bill.id }, { onSuccess: onDone })}
        >
          Mark paid
        </button>
      </div>
    </div>
  )
}
