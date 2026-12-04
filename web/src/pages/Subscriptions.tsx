// Subscriptions, a section of Spending: what they cost a year and how much
// of a typical month that is, each one biggest first with when it renews and
// any price that went up, then charges in your history that repeat like one
// but are not tracked yet. Subscriptions are tracked, changed and removed in
// Bills; every row opens its own there.

import { Link } from 'react-router-dom'
import { useAction } from '../api/hooks'
import { Card } from '../components/design/Card'
import { SectionHead } from '../components/design/SectionHead'
import { Shell } from '../components/Shell'
import { LoadingOrError } from '../components/ui'
import { paths } from '../routes'
import { useSpendingSections } from './spending/sections'
import { FoundSubscriptions } from './subscriptions/FoundSubscriptions'
import { SubscriptionRows } from './subscriptions/SubscriptionRows'
import { SubscriptionsLead } from './subscriptions/SubscriptionsLead'
import { summarize, typicalMonthCents } from './subscriptions/summary'

/** Whole months read for a typical one: three, and the one running. */
const MONTHS_READ = 4

export function SubscriptionsPage() {
  const bills = useAction('list_bills')
  const totals = useAction('get_monthly_totals', { months: MONTHS_READ })
  const subs = bills.data && summarize(bills.data.bills)
  return (
    <Shell columns sections={useSpendingSections()}>
      <h1>Subscriptions</h1>
      {!subs && <LoadingOrError error={bills.error} />}
      {subs?.list.length === 0 && <NoneTracked />}
      {subs && subs.list.length > 0 && (
        <>
          <SubscriptionsLead
            subs={subs}
            typicalMonthCents={totals.data ? typicalMonthCents(totals.data) : null}
          />
          <SubscriptionRows subs={subs} />
        </>
      )}
      {subs && <FoundSubscriptions />}
    </Shell>
  )
}

/** Before any bill is tracked as a subscription: where to track one. */
function NoneTracked() {
  return (
    <Card static="empty" label="Subscriptions" className="stack-sm">
      <SectionHead icon="repeat" title="No subscriptions tracked" />
      <p className="muted">
        Track a streaming service, an app or anything else that renews by marking it a subscription
        in Bills.
      </p>
      <Link to={paths.bills()} className="btn tap">
        Open Bills
      </Link>
    </Card>
  )
}
