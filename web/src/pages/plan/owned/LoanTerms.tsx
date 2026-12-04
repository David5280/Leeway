// A loan's terms in the owned and owed form: its rate, and its repayment
// plan, set either way round. Give the monthly payment and the form says the
// month it is paid off; or give the month it should be paid off, like a loan
// from family due back by June, and the form works out the payment and fills
// it in. Only the payment is saved; the month is worked out from it.

import { useState } from 'react'
import { Segmented, Setting } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { monthYear, parseRate } from '../../../lib/format'
import { parseMoney } from '../../../lib/typedMoney'
import { todayIn } from '../../../../../server/src/lib/dates'
import type { OwnedText } from './ownedText'
import { lastPaymentMonth, paymentsToClear, paymentsUntil, paymentToClear } from './repayment'

type PlanBy = 'payment' | 'end'

const PLAN_BY = [
  { value: 'payment', label: 'Monthly payment' },
  { value: 'end', label: 'End date' },
] as const

type Change = (change: Partial<OwnedText>) => void

/** "12 payments", or "1 payment". */
const paymentsWords = (count: number) => `${count} payment${count === 1 ? '' : 's'}`

export function LoanTerms({ text, onChange }: { text: OwnedText; onChange: Change }) {
  const [planBy, setPlanBy] = useState<PlanBy>('payment')
  return (
    <>
      <Setting label="Rate, %" hint="Optional. Leave blank for a loan with no interest">
        <input
          className="input num"
          style={{ width: 100 }}
          inputMode="decimal"
          aria-label="Rate, %"
          value={text.rate}
          onChange={(e) => onChange({ rate: e.target.value })}
        />
      </Setting>
      <Setting label="Pay it back by" hint="Optional. Sets the repayment plan">
        <Segmented label="Pay it back by" value={planBy} options={PLAN_BY} onChange={setPlanBy} />
      </Setting>
      {planBy === 'payment' ? (
        <PaymentPlan text={text} onChange={onChange} />
      ) : (
        <EndDatePlan text={text} onChange={onChange} />
      )}
    </>
  )
}

/** What is owed and the rate, as numbers, or null while what is owed is not a number above zero. */
function useLoan(text: OwnedText) {
  const { settings } = useApp()
  const balanceCents = parseMoney(text.amount)
  const loan = balanceCents && balanceCents > 0 ? { balanceCents, apr: parseRate(text.rate) } : null
  return { loan, today: todayIn(settings.timeZone), locale: settings.locale }
}

/** The payment typed, and the month it clears the loan. */
function PaymentPlan({ text, onChange }: { text: OwnedText; onChange: Change }) {
  const { loan, today, locale } = useLoan(text)
  const paymentCents = parseMoney(text.payment)
  let outcome: string | null = null
  if (loan && paymentCents && paymentCents > 0) {
    const payments = paymentsToClear(loan.balanceCents, loan.apr, paymentCents)
    outcome =
      payments === null
        ? 'This payment never pays it off: it does not cover the interest.'
        : `Paid off ${monthYear(lastPaymentMonth(today, payments), locale)}, ${paymentsWords(payments)}.`
  }
  return (
    <>
      <Setting label="Monthly payment" hint="Optional">
        <input
          className="input num"
          style={{ width: 130 }}
          inputMode="decimal"
          aria-label="Monthly payment"
          value={text.payment}
          onChange={(e) => onChange({ payment: e.target.value })}
        />
      </Setting>
      {outcome && (
        <p className="small muted" role="status">
          {outcome}
        </p>
      )}
    </>
  )
}

/** What the month picked means: the payment and how many, or what is missing. */
function endDateWords(
  payments: number | null,
  paymentCents: number | null,
  exact: (cents: number) => string,
): string | null {
  if (payments === null) return null
  if (payments <= 0) return 'Pick a month after this one.'
  if (paymentCents === null) return 'Fill in what is still owed first.'
  return `${exact(paymentCents)} a month, ${paymentsWords(payments)}. Saved as the monthly payment.`
}

/** The month it should be paid off by, which fills in the payment that does it. */
function EndDatePlan({ text, onChange }: { text: OwnedText; onChange: Change }) {
  const { loan, today } = useLoan(text)
  const { exact } = useApp()
  const [month, setMonth] = useState('')
  // The month input reads YYYY-MM; the first payment is next month.
  const payments = month ? paymentsUntil(today, `${month}-01`) : null
  const clears = loan !== null && payments !== null && payments > 0
  const paymentCents = clears ? paymentToClear(loan.balanceCents, loan.apr, payments) : null
  const words = endDateWords(payments, paymentCents, exact)

  function pick(next: string) {
    setMonth(next)
    const count = next ? paymentsUntil(today, `${next}-01`) : 0
    if (loan && count > 0) {
      onChange({ payment: String(paymentToClear(loan.balanceCents, loan.apr, count) / 100) })
    }
  }

  return (
    <>
      <Setting label="Paid off by">
        <input
          type="month"
          className="input"
          style={{ width: 'auto' }}
          aria-label="Paid off by"
          min={lastPaymentMonth(today, 1).slice(0, 7)}
          value={month}
          onChange={(e) => pick(e.target.value)}
        />
      </Setting>
      {words && (
        <p className="small muted" role="status">
          {words}
        </p>
      )}
    </>
  )
}
