// Bills and ahead, a section of Spending: everything that repeats, and what
// is coming. Checking until payday leads, as a line down through each bill
// due before it (plan/CashFlow.tsx), then which paycheck pays which bill
// (plan/PaycheckBills.tsx). Then the bills, the subscriptions (what
// they cost a year, each one biggest first with any price that went up), what
// each card still owes, and the six weeks ahead week by week (plan/Ahead.tsx),
// then charges in your history that repeat but are not tracked yet. Every
// bill opens its form right here, and "?bill=<id>" opens straight onto that
// one (paths.bills), which is how Coming up's rows get here.

import { useAction } from '../api/hooks'
import { Shell } from '../components/Shell'
import { ShareDetailsPrompt } from '../components/bank/ShareDetailsPrompt'
import { LoadingOrError } from '../components/ui'
import { useApp } from '../lib/app'
import { isoDaysAgo } from '../lib/dates'
import { billFields } from './plan/BillForm'
import { BillEditor, useBillEditing } from './plan/BillEditor'
import { AheadSection } from './plan/Ahead'
import { BillList } from './plan/Bills'
import { CardPayments } from './plan/CardPayments'
import { CashFlowCard } from './plan/CashFlow'
import { PaycheckBills } from './plan/PaycheckBills'
import { FoundCharges } from './plan/FoundCharges'
import { useSpendingSections } from './spending/sections'
import { SubscriptionsPart } from './subscriptions/SubscriptionsPart'

/** Only the usual month is read, so the fewest months the action gives. */
const MONTHS_READ = 2

export function BillsPage() {
  const { settings } = useApp()
  const today = isoDaysAgo(0, settings.timeZone)
  const bills = useAction('list_bills')
  const categories = useAction('list_categories')
  const totals = useAction('get_monthly_totals', { months: MONTHS_READ })
  const { editing, open, close } = useBillEditing(bills.data?.bills, today)
  return (
    <Shell columns sections={useSpendingSections()}>
      <h1>Bills and ahead</h1>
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
          <CashFlowCard />
          <PaycheckBills />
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
          <AheadSection />
          <ShareDetailsPrompt detail="liabilities" />
          <FoundCharges />
        </>
      )}
    </Shell>
  )
}
