// Subscriptions, a section of Spending: what they cost a year and how much
// of a typical month that is, each one biggest first with when it renews and
// any price that went up, then charges in your history that repeat like one
// but are not tracked yet. Everything is done right here: a row opens its
// form, Add a subscription starts one, and a charge found is tracked in a tap.
// "/spending/subscriptions?bill=<id>" opens straight onto that one.

import { useAction } from '../api/hooks'
import { Card } from '../components/design/Card'
import { SectionHead } from '../components/design/SectionHead'
import { Shell } from '../components/Shell'
import { LoadingOrError } from '../components/ui'
import { useApp } from '../lib/app'
import { isoDaysAgo } from '../lib/dates'
import { billFields } from './plan/BillForm'
import { BillEditor, useBillEditing } from './plan/BillEditor'
import { useSpendingSections } from './spending/sections'
import { FoundSubscriptions } from './subscriptions/FoundSubscriptions'
import { SubscriptionRows } from './subscriptions/SubscriptionRows'
import { SubscriptionsLead } from './subscriptions/SubscriptionsLead'
import { summarize, typicalMonthCents } from './subscriptions/summary'

/** Whole months read for a typical one: three, and the one running. */
const MONTHS_READ = 4

export function SubscriptionsPage() {
  const { settings } = useApp()
  const today = isoDaysAgo(0, settings.timeZone)
  const bills = useAction('list_bills')
  const categories = useAction('list_categories')
  const totals = useAction('get_monthly_totals', { months: MONTHS_READ })
  const { editing, open, close } = useBillEditing(bills.data?.bills, today)
  const subs = bills.data && summarize(bills.data.bills)
  // A new one starts as a subscription, so nothing needs switching in the form.
  const add = () => open({ initial: billFields({ kind: 'subscription' }, today) })
  return (
    <Shell columns sections={useSpendingSections()}>
      <h1>Subscriptions</h1>
      {!subs && <LoadingOrError error={bills.error} />}
      {editing && categories.data && (
        <BillEditor
          // A new key resets the form when a different one is opened.
          key={editing.bill?.id ?? 'new'}
          editing={editing}
          categories={categories.data}
          onClose={close}
        />
      )}
      {subs?.list.length === 0 && <NoneTracked onAdd={add} />}
      {subs && subs.list.length > 0 && (
        <>
          <SubscriptionsLead
            subs={subs}
            typicalMonthCents={totals.data ? typicalMonthCents(totals.data) : null}
          />
          <SubscriptionRows subs={subs} onAdd={add} />
        </>
      )}
      {subs && <FoundSubscriptions />}
    </Shell>
  )
}

/** Before any subscription is tracked: a way to add one. */
function NoneTracked({ onAdd }: { onAdd: () => void }) {
  return (
    <Card static="empty" label="Subscriptions" className="stack-sm">
      <SectionHead icon="repeat" title="No subscriptions tracked" />
      <p className="muted">Add a streaming service, an app or anything else that renews.</p>
      <button type="button" className="btn primary tap" onClick={onAdd}>
        Add a subscription
      </button>
    </Card>
  )
}
