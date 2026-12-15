// Bills and subscriptions, a section of Spending: everything that repeats, in
// one place. The bills, then the subscriptions (what they cost a year, each
// one biggest first with any price that went up), then what each card still
// owes, then charges in your history that repeat but are not tracked yet.
// Every row opens its form right here, and "?bill=<id>" opens straight onto
// that one (paths.bills), which is how Coming up's rows get here.

import { useAction } from '../api/hooks'
import { Shell } from '../components/Shell'
import { ShareDetailsPrompt } from '../components/bank/ShareDetailsPrompt'
import { LoadingOrError } from '../components/ui'
import { useApp } from '../lib/app'
import { isoDaysAgo } from '../lib/dates'
import { billFields } from './plan/BillForm'
import { BillEditor, useBillEditing } from './plan/BillEditor'
import { BillList } from './plan/Bills'
import { CardPayments } from './plan/CardPayments'
import { FoundCharges } from './plan/FoundCharges'
import { useSpendingSections } from './spending/sections'
import { SubscriptionsPart } from './subscriptions/SubscriptionsPart'
import { typicalMonthCents } from './subscriptions/summary'

/** Whole months read for a typical one: three, and the one running. */
const MONTHS_READ = 4

export function BillsPage() {
  const { settings } = useApp()
  const today = isoDaysAgo(0, settings.timeZone)
  const bills = useAction('list_bills')
  const categories = useAction('list_categories')
  const totals = useAction('get_monthly_totals', { months: MONTHS_READ })
  const { editing, open, close } = useBillEditing(bills.data?.bills, today)
  return (
    <Shell columns sections={useSpendingSections()}>
      <h1>Bills and subscriptions</h1>
      {!bills.data || !categories.data ? (
        <LoadingOrError error={bills.error ?? categories.error} />
      ) : (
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
          <BillList
            totals={bills.data}
            onOpen={(bill) => open({ bill, initial: billFields(bill, today) })}
            onAdd={() => open({ initial: billFields({}, today) })}
          />
          <SubscriptionsPart
            bills={bills.data.bills}
            typicalMonthCents={totals.data ? typicalMonthCents(totals.data) : null}
            // A new one starts as a subscription, so nothing needs switching in the form.
            onAdd={() => open({ initial: billFields({ kind: 'subscription' }, today) })}
          />
          <CardPayments payments={bills.data.cardPayments} today={today} />
          <ShareDetailsPrompt detail="liabilities" />
          <FoundCharges />
        </>
      )}
    </Shell>
  )
}
