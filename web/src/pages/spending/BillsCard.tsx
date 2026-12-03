// Bills and subscriptions on Spending, after the budgets: what the tracked
// bills cost a month (subscriptions among them), then the next few due,
// soonest first, each with where it stands. The whole card opens every bill
// and subscription (pages/Bills.tsx), where they are added and changed.
// Bills are spending, so they live here; Payday only says how much of the
// paycheck goes to them. With none tracked yet, the card says so and still
// leads there, where repeating charges found in history wait to be tracked.

import type { Bill } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { LoadingOrError } from '../../components/ui'
import { useApp } from '../../lib/app'
import { paths } from '../../routes'
import { billStatus } from '../plan/text'

export const BILLS_CARD_NAME = 'Bills and subscriptions'

/** Bills listed at most; the rest are a tap away. */
export const BILLS_SHOWN = 3

/** The line under the bills: how many more there are, or where they all are. */
export const moreBillsWords = (more: number): string =>
  more > 0
    ? `${more} more, and repeating charges Leeway found`
    : 'All bills, and repeating charges Leeway found'

export function BillsCard() {
  const found = useAction('list_bills')
  if (!found.data) {
    return (
      <Card static="empty" label={BILLS_CARD_NAME} className="stack-sm">
        <SectionHead icon="receipt" title={BILLS_CARD_NAME} />
        <LoadingOrError error={found.error} />
      </Card>
    )
  }
  const { bills, monthlyCents, subscriptionsMonthlyCents } = found.data
  // list_bills comes soonest due first, so the first few are the next ones due.
  const shown = bills.slice(0, BILLS_SHOWN)
  return (
    <Card to={paths.bills()} label={BILLS_CARD_NAME} className="stack-sm">
      <SectionHead
        icon="receipt"
        title={BILLS_CARD_NAME}
        aside={
          bills.length > 0 ? (
            <span className="small muted">
              <Money cents={monthlyCents} /> a month
            </span>
          ) : undefined
        }
      />
      {bills.length === 0 ? (
        <span className="small muted">
          No bills tracked yet. Add one, or track a repeating charge Leeway found.
        </span>
      ) : (
        <>
          {subscriptionsMonthlyCents > 0 && (
            <span className="small muted">
              Subscriptions are <Money cents={subscriptionsMonthlyCents} /> of it.
            </span>
          )}
          {shown.map((bill) => (
            <BillLine key={bill.id} bill={bill} />
          ))}
          <span className="small muted">{moreBillsWords(bills.length - shown.length)}</span>
        </>
      )}
    </Card>
  )
}

/** One bill: its name, where it stands (due, paid or missing a payment) and its amount. */
function BillLine({ bill }: { bill: Bill }) {
  const { settings } = useApp()
  const status = billStatus(bill, settings.locale)
  return (
    <span className="list-row">
      <span className="grow stack-sm" style={{ gap: 0 }}>
        <span className="ellipsis">{bill.name}</span>
        <span className={`small ${status.tone || 'muted'}`}>{status.text}</span>
      </span>
      <Money cents={bill.amountCents} precision="cents" className="strong" />
    </span>
  )
}
