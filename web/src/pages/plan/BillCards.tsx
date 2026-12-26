// The bills and subscriptions themselves: the list, what each costs a year,
// what each card still owes, and charges that repeat but are not tracked yet.
// Every one opens its form right here, and "?bill=<id>" opens straight onto
// that one (paths.bills), which is how links from elsewhere get here. Both
// Bills pages, the current one and the rebuilt one, are drawn around these.

import type { ReactNode } from 'react'
import { useAction } from '../../api/hooks'
import { ShareDetailsPrompt } from '../../components/bank/ShareDetailsPrompt'
import { LoadingOrError } from '../../components/ui'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { SubscriptionsPart } from '../subscriptions/SubscriptionsPart'
import { BillEditor, useBillEditing } from './BillEditor'
import { billFields } from './BillForm'
import { BillList } from './Bills'
import { CardPayments } from './CardPayments'
import { FoundCharges } from './FoundCharges'

/** Only the usual month is read, so the fewest months the action gives. */
const MONTHS_READ = 2

export function BillCards({
  lead,
  ahead,
}: {
  /** What stands before the bills. */
  lead: ReactNode
  /** What is coming, after the card payments. */
  ahead?: ReactNode
}) {
  const { settings } = useApp()
  const today = isoDaysAgo(0, settings.timeZone)
  const bills = useAction('list_bills')
  const categories = useAction('list_categories')
  const totals = useAction('get_monthly_totals', { months: MONTHS_READ })
  const { editing, open, close } = useBillEditing(bills.data?.bills, today)
  if (!bills.data || !categories.data) {
    return <LoadingOrError error={bills.error ?? categories.error} />
  }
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
      {lead}
      <BillList
        totals={bills.data}
        onOpen={(bill) => open({ bill, initial: billFields(bill, today) })}
        onAdd={() => open({ initial: billFields({}, today) })}
      />
      <SubscriptionsPart
        bills={bills.data.bills}
        typicalMonthCents={totals.data?.usual?.spentCents ?? null}
        // A new one starts as a subscription, so nothing needs switching in the form.
        onAdd={() => open({ initial: billFields({ kind: 'subscription' }, today) })}
      />
      <CardPayments payments={bills.data.cardPayments} today={today} />
      {ahead}
      <ShareDetailsPrompt detail="liabilities" />
      <FoundCharges />
    </>
  )
}
