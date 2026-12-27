// A loan's terms in the owned and owed form: its rate, and its repayment
// plan, set either way round. Give the monthly payment and the form says the
// month it is paid off; or give the month it should be paid off, like a loan
// from family due back by June, and the form works out the payment and keeps
// it filled in as what is owed or the rate changes. Only the payment is
// saved; the month is worked out from it.

import { useEffect, useState } from 'react'
import { Segmented, Setting } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { monthYear, parseRate } from '../../../lib/format'
import { typedAmount } from '../../../lib/money'
import { parseMoney } from '../../../lib/typedMoney'
import { todayIn } from '../../../../../server/src/lib/dates'
import type { OwnedText } from './ownedText'
import {
  firstInterest,
  lastPaymentMonth,
  MAX_MONTHS,
  paymentsToClear,
  paymentsUntil,
  paymentToClear,
  type Repayment,
} from './repayment'

type PlanBy = 'payment' | 'end'

const PLAN_BY = [
  { value: 'payment', label: 'Monthly payment' },
  { value: 'end', label: 'End date' },
] as const

type Change = (change: Partial<OwnedText>) => void

/** A loan worked out from what was typed: what is owed, and its rate. */
interface Loan {
  balanceCents: number
  apr: number | null
}

/** A month as the month box gives it, 2027-06. Browsers without a month picker show a plain text box. */
const WHOLE_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

/** "12 payments", or "1 payment". */
const paymentsWords = (count: number) => `${count} payment${count === 1 ? '' : 's'}`

/** A rate typed that cannot be saved, unreadable or too high; blank is no rate. */
const rateUnsaveable = (rate: string) => rate.trim() !== '' && parseRate(rate) === null

/**
 * What is owed and the rate, as numbers. Null while what is owed is not a
 * number above zero, or while the rate cannot be saved, which the form
 * explains on save; working a plan out at no interest then would mislead.
 */
function readLoan(text: OwnedText): Loan | null {
  const balanceCents = parseMoney(text.amount)
  if (!balanceCents || balanceCents <= 0 || rateUnsaveable(text.rate)) return null
  return { balanceCents, apr: parseRate(text.rate) }
}

export function LoanTerms({ text, onChange }: { text: OwnedText; onChange: Change }) {
  const { settings, exact } = useApp()
  const [planBy, setPlanBy] = useState<PlanBy>('payment')
  // Kept here, so switching to the payment and back keeps the month picked.
  const [month, setMonth] = useState('')
  const today = todayIn(settings.timeZone)
  const loan = readLoan(text)
  const end = endPlan(loan, today, month)

  // The payment an end month needs, filled in whenever it changes: picking the
  // month, or changing what is owed or the rate after.
  const fill = planBy === 'end' && end.repayment ? typedAmount(end.repayment.paymentCents) : null
  useEffect(() => {
    if (fill !== null && text.payment !== fill) onChange({ payment: fill })
  }, [fill, text.payment, onChange])

  // A rate that cannot be saved gets no plan: the form says what is wrong on save.
  let words = ''
  if (!rateUnsaveable(text.rate)) {
    words =
      planBy === 'payment'
        ? paymentWords(loan, parseMoney(text.payment), today, settings.locale)
        : endWords(month, end, exact)
  }
  return (
    <>
      <Setting label="Rate, %" hint="Optional">
        <input
          className="input num"
          style={{ width: 100 }}
          inputMode="decimal"
          aria-label="Rate, %"
          value={text.rate}
          onChange={(e) => onChange({ rate: e.target.value })}
        />
      </Setting>
      <Setting label="Pay it back by">
        <Segmented label="Pay it back by" value={planBy} options={PLAN_BY} onChange={setPlanBy} />
      </Setting>
      {planBy === 'payment' ? (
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
      ) : (
        <Setting label="Paid off by">
          <input
            type="month"
            className="input"
            style={{ width: 'auto' }}
            aria-label="Paid off by"
            placeholder="2027-06"
            min={lastPaymentMonth(today, 1).slice(0, 7)}
            max={lastPaymentMonth(today, MAX_MONTHS).slice(0, 7)}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </Setting>
      )}
      {/* Always there, so a screen reader hears each new line; hidden while empty. */}
      <p className={words ? 'small muted' : 'visually-hidden'} role="status">
        {words}
      </p>
    </>
  )
}

/**
 * An end month worked out: how many payments until it (null for a month not
 * typed whole), and the payment that clears the loan by then, when it can.
 */
interface EndPlan {
  payments: number | null
  repayment: Repayment | null
}

function endPlan(loan: Loan | null, today: string, month: string): EndPlan {
  if (!WHOLE_MONTH.test(month)) return { payments: null, repayment: null }
  const payments = paymentsUntil(today, `${month}-01`)
  const fits = loan !== null && payments > 0 && payments <= MAX_MONTHS
  return {
    payments,
    repayment: fits ? paymentToClear(loan.balanceCents, loan.apr, payments) : null,
  }
}

/** What a typed payment means: the month it clears the loan, or that it never does. */
function paymentWords(
  loan: Loan | null,
  paymentCents: number | null,
  today: string,
  locale: string,
): string {
  if (!loan || !paymentCents || paymentCents <= 0) return ''
  const payments = paymentsToClear(loan.balanceCents, loan.apr, paymentCents)
  if (payments !== null) {
    const month = monthYear(lastPaymentMonth(today, payments), locale)
    return `Paid off ${month}, ${paymentsWords(payments)}.`
  }
  if (paymentCents <= firstInterest(loan.balanceCents, loan.apr)) {
    return 'This payment never pays it off: it does not cover the interest.'
  }
  return 'This payment takes more than 50 years to pay it off.'
}

/** What the month picked means: the payment and how many, or what is missing. */
function endWords(
  month: string,
  { payments, repayment }: EndPlan,
  exact: (cents: number) => string,
): string {
  if (month === '') return ''
  if (payments === null) return 'Type the month like 2027-06.'
  if (payments <= 0) return 'Pick a month after this one.'
  if (payments > MAX_MONTHS) return 'Pick a month within 50 years.'
  if (!repayment) return 'Fill in what is still owed first.'
  // The count the rounded payment really takes, as the payment side would say.
  const { paymentCents, payments: count } = repayment
  return `${exact(paymentCents)} a month, ${paymentsWords(count)}. Saved as the monthly payment.`
}
