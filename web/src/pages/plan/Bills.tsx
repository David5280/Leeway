// The bills on Bills and subscriptions: what they cost a month, drawn as one
// strip of their shares with the two biggest named (billShares.ts), then
// each bill that is not a subscription, soonest due first as the server
// sends them, with its color in the strip and its share, how often it comes,
// when it is due and what it costs. One usually paid on another day says so:
// its due date may be wrong here. A row opens its form, and Add a bill
// starts one. Subscriptions have their own part of the page (subscriptions/).

import type { CSSProperties } from 'react'
import type { Bill, Bills } from '../../api/client'
import { ShareStrip, type StripPart } from '../../components/charts/ShareStrip'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { plural } from '../../../../server/src/lib/words'
import { useAction } from '../../api/hooks'
import { useApp } from '../../lib/app'
import { shareText } from '../../lib/money'
import { billParts, biggestWords } from './billShares'
import { BILL_CADENCES, billStatus } from './text'

function BillRow({
  bill,
  part,
  daysOff,
  onEdit,
}: {
  bill: Bill
  /** Its part in the strip above; none for a bill that costs nothing a month. */
  part: StripPart | undefined
  /** Days from its due date to when it is usually paid, where they differ. */
  daysOff: number | undefined
  onEdit: () => void
}) {
  const { settings } = useApp()
  const status = billStatus(bill, settings.locale)
  const averageCents = bill.averageCents ?? bill.learnedAverageCents
  return (
    <button type="button" className="list-row" onClick={onEdit}>
      <span className="grow stack-sm" style={{ gap: 0, textAlign: 'left' }}>
        <span className="bill-name">
          {part && (
            <span
              className="share-dot"
              style={{ '--c': part.color } as CSSProperties}
              aria-hidden="true"
            />
          )}
          {bill.name}
        </span>
        <span className="small muted">
          {BILL_CADENCES[bill.cadence]}
          {bill.autopay ? ', autopay' : ''}
          {bill.paymentsLeft !== null && `, ${bill.paymentsLeft} left`}
          {averageCents !== null && (
            <>
              , averages <Money cents={averageCents} precision="cents" />
            </>
          )}
          {part && ` · ${shareText(part.part)} of your bills`}
        </span>
        {daysOff !== undefined && (
          <span className="small">
            Usually paid {plural(Math.abs(daysOff), 'day')} {daysOff < 0 ? 'before' : 'after'} this
            due date
          </span>
        )}
      </span>
      <span className="stack-sm" style={{ gap: 0, textAlign: 'right' }}>
        <Money cents={bill.amountCents} precision="cents" />
        <span className={`small ${status.tone || 'muted'}`}>{status.text}</span>
      </span>
    </button>
  )
}

export function BillList({
  totals,
  onOpen,
  onAdd,
}: {
  totals: Bills
  onOpen: (bill: Bill) => void
  onAdd: () => void
}) {
  const bills = totals.bills.filter((bill) => bill.kind !== 'subscription')
  // The server's totals, so this figure always agrees with Spending's card.
  const billsMonthlyCents = totals.monthlyCents - totals.subscriptionsMonthlyCents
  const parts = billParts(totals)
  const partOf = new Map(parts.map((part) => [part.key, part]))
  const biggest = biggestWords(parts)
  const paidOn = useAction('get_bill_days').data ?? []
  return (
    <Card static="list" label="Bills" className="stack-sm">
      <div className="row-between wrap">
        <div>
          <h2>Bills</h2>
          {totals.monthlyCents > 0 && (
            <span className="small muted">
              About <Money cents={billsMonthlyCents} /> a month,{' '}
              <Money cents={totals.monthlyCents} /> with subscriptions
            </span>
          )}
        </div>
        <button type="button" className="btn primary" onClick={onAdd}>
          Add a bill
        </button>
      </div>
      {parts.length > 1 && (
        <>
          <ShareStrip parts={parts} />
          {biggest && <span className="small muted">{biggest}</span>}
        </>
      )}
      {bills.length === 0 && (
        <p className="empty">No bills yet. Add one, or track one found below.</p>
      )}
      {bills.map((bill) => (
        <BillRow
          key={bill.id}
          bill={bill}
          part={partOf.get(bill.id)}
          daysOff={paidOn.find(({ billId }) => billId === bill.id)?.daysOff}
          onEdit={() => onOpen(bill)}
        />
      ))}
    </Card>
  )
}
