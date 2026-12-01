// Card and loan payments as their banks report them, beside the bills: when
// each is due, what is still owed toward its minimum, and the statement
// balance that leaves a card no interest. The bank sets these, so a row opens
// the card or loan rather than a form.

import { Link } from 'react-router-dom'
import type { CardPayment } from '../../api/client'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { accountDetailPath } from '../../lib/accounts'
import { relativeDay, shortDate } from '../../lib/format'

function PaymentRow({ payment, today }: { payment: CardPayment; today: string }) {
  const { settings } = useApp()
  const due = payment.overdue
    ? `Overdue since ${shortDate(payment.dueDate, settings.locale)}`
    : `Due ${relativeDay(payment.dueDate, today, settings.locale)}`
  // Only worth saying when paying more than the minimum is what avoids interest.
  const statement =
    payment.statementCents !== null && payment.statementCents > payment.minimumCents ? (
      <>
        , <Money cents={payment.statementCents} precision="cents" /> avoids interest
      </>
    ) : null
  return (
    <Link to={accountDetailPath(payment.accountId)} className="list-row clickrow">
      <span className="grow stack-sm" style={{ gap: 0, textAlign: 'left' }}>
        <span style={{ fontWeight: 500 }}>{payment.name}</span>
        <span className="small muted">Minimum{statement}</span>
      </span>
      <span className="stack-sm" style={{ gap: 0, textAlign: 'right' }}>
        <Money cents={payment.minimumCents} precision="cents" />
        <span className={`small ${payment.overdue ? 'over' : 'muted'}`}>{due}</span>
      </span>
    </Link>
  )
}

/** Every card and loan payment still owed, soonest first; nothing when none is. */
export function CardPayments({ payments, today }: { payments: CardPayment[]; today: string }) {
  if (payments.length === 0) return null
  return (
    <Card static="list" label="Card and loan payments" className="stack-sm">
      <div>
        <h2>Card and loan payments</h2>
        <span className="small muted">From your banks. Payday counts the ones due before it.</span>
      </div>
      {payments.map((payment) => (
        <PaymentRow key={payment.accountId} payment={payment} today={today} />
      ))}
    </Card>
  )
}
