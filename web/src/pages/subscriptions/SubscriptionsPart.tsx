// The subscriptions on Bills and subscriptions: what they cost a year against
// a typical month, with a strip of their shares, then each one biggest first.
// Before any is tracked, a way to add one.

import type { Bill } from '../../api/client'
import { Card } from '../../components/design/Card'
import { SectionHead } from '../../components/design/SectionHead'
import { SubscriptionRows } from './SubscriptionRows'
import { SubscriptionsLead } from './SubscriptionsLead'
import { summarize } from './summary'

export function SubscriptionsPart({
  bills,
  typicalMonthCents,
  onAdd,
}: {
  bills: Bill[]
  /** A typical month's spending, to measure them against; null before there is one. */
  typicalMonthCents: number | null
  onAdd: () => void
}) {
  const subs = summarize(bills)
  if (subs.list.length === 0) return <NoneTracked onAdd={onAdd} />
  return (
    <>
      <SubscriptionsLead subs={subs} typicalMonthCents={typicalMonthCents} />
      <SubscriptionRows subs={subs} onAdd={onAdd} />
    </>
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
