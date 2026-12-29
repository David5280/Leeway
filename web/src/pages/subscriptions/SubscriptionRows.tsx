// Every subscription, biggest first: its color from the strip above, when it
// next renews, what it costs a month and a year, and a bar against the
// biggest so the order reads at a glance. One last charged more than tracked
// says by how much, in amber: a price that went up. One usually paid
// on another day than it renews says so too (plan/UsualDay.tsx). Each row opens its form
// right here, and Add a subscription starts a new one.

import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'
import type { Bill } from '../../api/client'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { Progress } from '../../components/ui'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { relativeDay } from '../../lib/format'
import { paths } from '../../routes'
import { BILL_CADENCES } from '../plan/text'
import { UsualDay } from '../plan/UsualDay'
import type { Subscription, Subscriptions } from './summary'

export function SubscriptionRows({ subs, onAdd }: { subs: Subscriptions; onAdd: () => void }) {
  const biggest = subs.list[0]?.monthlyCents ?? 0
  return (
    <Card static="list" label="Each subscription" className="stack-sm">
      <SectionHead
        icon="receipt"
        title="Biggest first"
        aside={
          // Short, so the heading beside it stays on one line on a phone.
          <button
            type="button"
            className="btn primary"
            aria-label="Add a subscription"
            onClick={onAdd}
          >
            Add
          </button>
        }
      />
      {subs.list.map((one) => (
        <SubscriptionRow key={one.bill.id} one={one} biggest={biggest} />
      ))}
    </Card>
  )
}

/** What its next due date is: a renewal that has come and gone unpaid never "renews" on a past day. */
const PAST_WORDS: Partial<Record<Bill['status'], string>> = {
  on_its_way: 'renewed',
  overdue: 'overdue since',
}

function SubscriptionRow({ one, biggest }: { one: Subscription; biggest: number }) {
  const { money, settings } = useApp()
  const today = isoDaysAgo(0, settings.timeZone)
  const { bill } = one
  const overdue = bill.status === 'overdue'
  return (
    <Link to={paths.bills(bill.id)} className="sub-row clickrow">
      <span className="row-between sub-row-top">
        <span className="share-dot" style={{ '--c': one.color } as CSSProperties} />
        <span className="grow stack-sm sub-row-words">
          <span className="ellipsis sub-row-name">{bill.name}</span>
          <span className={`small ${overdue ? 'over' : 'muted'}`}>
            {BILL_CADENCES[bill.cadence]}
            {bill.cadence !== 'month' && (
              <>
                {' '}
                at <Money cents={bill.amountCents} precision="cents" />
              </>
            )}
            , {PAST_WORDS[bill.status] ?? 'renews'}{' '}
            {relativeDay(bill.nextDueDate, today, settings.locale)}
          </span>
          <UsualDay billId={bill.id} />
          {one.raisedCents !== null && (
            <span className="small warn">
              Last charge was <Money cents={one.raisedCents} precision="cents" /> more
            </span>
          )}
        </span>
        <span className="stack-sm sub-row-cost">
          <span>
            <Money cents={one.monthlyCents} precision="cents" />{' '}
            <span className="small muted">a month</span>
          </span>
          <span className="small muted">
            <Money cents={one.yearlyCents} /> a year
          </span>
        </span>
      </span>
      <Progress
        percent={biggest > 0 ? (one.monthlyCents / biggest) * 100 : 0}
        color={one.color}
        aria-label={`${bill.name}: ${money(one.monthlyCents)} a month`}
      />
    </Link>
  )
}
