// What Subscriptions leads with: what they cost a year, the figure that
// shows what they really add up to, with the month and how much of a
// typical month's spending that is, then one strip of their shares so the
// biggest stand out at a glance. The card opens the math.

import type { CSSProperties } from 'react'
import { Card } from '../../components/design/Card'
import { KeyFigure } from '../../components/design/KeyFigure'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { subscriptionsDrill } from '../../lib/drills/subscriptions'
import { shareOfSpending, type Subscriptions } from './summary'

export function SubscriptionsLead({
  subs,
  typicalMonthCents,
}: {
  subs: Subscriptions
  /** A typical month's spending, to measure them against; null before there is one. */
  typicalMonthCents: number | null
}) {
  const count = subs.list.length
  const against =
    typicalMonthCents === null ? null : shareOfSpending(subs.monthlyCents, typicalMonthCents)
  return (
    <Card drill={subscriptionsDrill(subs)} label="Subscriptions a year" className="stack-sm">
      <SectionHead icon="repeat" title="Subscriptions" />
      <KeyFigure
        label="A year"
        cents={subs.yearlyCents}
        caption={
          <>
            <Money cents={subs.monthlyCents} /> a month across {count}{' '}
            {count === 1 ? 'subscription' : 'subscriptions'}. {against}
          </>
        }
      />
      <span className="share-strip" aria-hidden="true">
        {subs.list.map((one) => (
          <span
            key={one.bill.id}
            className="share-part"
            style={{ '--c': one.color, flexGrow: one.monthlyCents } as CSSProperties}
          />
        ))}
      </span>
    </Card>
  )
}
