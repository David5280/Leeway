// On a card's or loan's page, what its bank reports beyond the balance: the
// next payment and when it is due, the statement balance that leaves a card
// no interest, the last payment, interest charged, and every rate. Read only,
// since the bank sets these; nothing shows for an account the bank says
// nothing more about.

import type { ReactNode } from 'react'
import type { Account } from '../../api/client'
import { Card } from '../../components/design/Card'
import { statementLeft } from '../../../../server/src/domain/liabilities/statement'
import { laterOnStatement } from '../../../../server/src/domain/paymentPlans/plan'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { useApp } from '../../lib/app'
import { kindIcon } from '../../lib/accountCards'
import { isoDaysAgo } from '../../lib/dates'
import { monthYear, shortDate } from '../../lib/format'
import { percentText } from '../../lib/money'

type BankDetails = NonNullable<Account['bankDetails']>
type BankRate = BankDetails['rates'][number]

const RATE_NAMES: Record<BankRate['type'], string> = {
  purchase: 'Purchases APR',
  cash: 'Cash advances APR',
  balance_transfer: 'Balance transfers APR',
  special: 'Special rate APR',
}

/** One label and value row of the facts panel. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** The lead line: the next payment and its due date, in red once overdue. */
function NextPayment({ details }: { details: BankDetails }) {
  const { settings } = useApp()
  const { minimumPaymentCents: minimum, nextPaymentDueDate: due } = details
  if (minimum === null && due === null) return null
  // Paid, or nothing was asked: a $0.00 with a date would read as something to do.
  if (minimum === 0 && !details.isOverdue) return <p style={{ fontSize: 17 }}>No payment due</p>
  const what = details.kind === 'mortgage' ? 'Payment' : 'Minimum'
  // The amount carries its own leading space, so a payment with none reads "Minimum due Dec 5".
  const amount = minimum !== null && (
    <>
      {' '}
      <Money cents={minimum} precision="cents" className="mid-number" />
    </>
  )
  const date = due ? shortDate(due, settings.locale) : null
  if (details.isOverdue) {
    return (
      <p className="over" style={{ fontSize: 17 }}>
        Overdue: {what.toLowerCase()}
        {amount} {date ? `was due ${date}` : 'is past due'}
      </p>
    )
  }
  return (
    <p style={{ fontSize: 17 }}>
      {what}
      {amount} {date ? `due ${date}` : 'due'}
    </p>
  )
}

/** The facts panel's rows, in reading order; only those the bank gave. */
function factRows(details: BankDetails, locale: string): ReactNode[] {
  const rows: ReactNode[] = []
  if (details.pastDueCents !== null && details.pastDueCents > 0) {
    rows.push(
      <Fact key="past-due" label="Past due">
        <Money cents={details.pastDueCents} precision="cents" tone="problem" />
      </Fact>,
    )
  }
  if (details.lastPaymentCents !== null) {
    const on = details.lastPaymentDate ? ` on ${shortDate(details.lastPaymentDate, locale)}` : ''
    rows.push(
      <Fact key="last-payment" label="Last payment">
        <Money cents={details.lastPaymentCents} precision="cents" />
        {on}
      </Fact>,
    )
  }
  if (details.interestChargedCents !== null) {
    rows.push(
      <Fact key="interest" label="Interest last statement">
        <Money cents={details.interestChargedCents} precision="cents" />
      </Fact>,
    )
  }
  // A card lists each of its rates, with the part of the balance each applies to; a loan has one.
  if (details.kind === 'credit') {
    details.rates.forEach((rate, index) =>
      rows.push(
        <Fact key={`rate-${index}`} label={RATE_NAMES[rate.type]}>
          {percentText(rate.aprPercent, locale)}
          {rate.balanceCents !== null && (
            <>
              {' '}
              on <Money cents={rate.balanceCents} />
            </>
          )}
        </Fact>,
      ),
    )
  } else if (details.aprPercent !== null) {
    rows.push(
      <Fact key="rate" label="Rate">
        {percentText(details.aprPercent, locale)}
      </Fact>,
    )
  }
  if (details.payoffDate) {
    rows.push(
      <Fact key="payoff" label={details.kind === 'mortgage' ? 'Matures' : 'Paid off around'}>
        {monthYear(details.payoffDate, locale)}
      </Fact>,
    )
  }
  return rows
}

/**
 * Paying the statement balance by the due date, or all of it but what is on a
 * 0% payment plan, leaves a card no interest to charge. Said only while it still can be: not once the bank shows it paid,
 * and not after the due date, until the next statement.
 */
function StatementNote({ account, details }: { account: Account; details: BankDetails }) {
  const { settings } = useApp()
  // Null for a loan or with no statement balance, and 0 once a payment covers it.
  const left = statementLeft(account)
  if (!left) return null
  const onPlansCents = laterOnStatement(account)
  const asked = details.lastStatementBalanceCents! - onPlansCents
  const today = isoDaysAgo(0, settings.timeZone)
  if (details.nextPaymentDueDate && details.nextPaymentDueDate < today) return null
  const by = details.nextPaymentDueDate
    ? ` by ${shortDate(details.nextPaymentDueDate, settings.locale)}`
    : ''
  return (
    <span className="small muted">
      Pay {left < asked && 'the rest of '}
      {onPlansCents > 0 ? 'everything but your 0% plan' : 'the statement balance'},{' '}
      <Money cents={left} precision="cents" />
      {by}, to avoid interest.
    </span>
  )
}

export function BankDetailsCard({ account }: { account: Account }) {
  const { settings } = useApp()
  const details = account.bankDetails
  if (!details) return null
  const rows = factRows(details, settings.locale)
  return (
    <Card static="list" label="From your bank" className="stack-sm">
      <SectionHead icon={kindIcon(account.kind)} title="From your bank" />
      <NextPayment details={details} />
      <StatementNote account={account} details={details} />
      {rows.length > 0 && <dl className="facts">{rows}</dl>}
    </Card>
  )
}
