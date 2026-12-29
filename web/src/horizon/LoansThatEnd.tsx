// The loans, leases and plans paid as bills that end: when each does, and what comes
// back a month. One Leeway only knows as a bill that goes on forever is asked
// about right here, where the answer moves the dates on the page: Debts, for
// when the cards are clear, and Retirement, for when work is a choice.

import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { financingOf, paysOff } from '../../../server/src/domain/billFinancing'
import { plural } from '../../../server/src/lib/words'
import type { Bill } from '../api/client'
import { useAction, useActionMutation } from '../api/hooks'
import { Money } from '../components/design/Money'
import { ErrorNote } from '../components/ui'
import { useApp } from '../lib/app'
import { monthYear } from '../lib/format'
import { paths } from '../routes'
import './loans.css'

export function LoansThatEnd({
  title: words,
  children,
}: {
  title: string
  /** What an ending changes on this page, in a sentence. */
  children: ReactNode
}) {
  const title = useId()
  const { data } = useAction('list_bills')
  const loans = (data?.bills ?? []).filter((bill) => bill.lastDueOn !== null || paysOff(bill))
  if (loans.length === 0) return null
  return (
    <section className="hz-wide hz-loans" aria-labelledby={title}>
      <h2 id={title}>{words}</h2>
      <p className="hz-hint">{children}</p>
      <ul>
        {loans.map((loan) => (
          <li key={loan.id}>
            {loan.lastDueOn === null ? (
              <WhenDone loan={loan} />
            ) : (
              <Dated loan={loan} lastDueOn={loan.lastDueOn} />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A loan with its last payment known. */
function Dated({ loan, lastDueOn }: { loan: Bill; lastDueOn: string }) {
  const { settings } = useApp()
  return (
    <>
      <p>
        <strong>{loan.name}</strong> gives back{' '}
        <strong className="hz-tone-save">
          <Money cents={loan.monthlyCents} /> a month
        </strong>{' '}
        after {monthYear(lastDueOn, settings.locale)}, {plural(loan.paymentsLeft!, 'payment')} from
        now{financingOf(loan) === 'lease' && ', unless you buy it or lease again'}.
      </p>
      <Link to={paths.bills(loan.id)} className="hz-link">
        Change it
      </Link>
    </>
  )
}

/** Asks for the day of a loan's last payment, and keeps it. */
function WhenDone({ loan }: { loan: Bill }) {
  const [day, setDay] = useState('')
  const save = useActionMutation('update_bill')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate({ id: loan.id, lastDueOn: day })
  }
  return (
    <form onSubmit={submit}>
      <label>
        <span>
          When is the last payment on <strong>{loan.name}</strong>? Until you say, Leeway plans on
          you paying its <Money cents={loan.monthlyCents} /> a month for good.
        </span>
        <input
          type="date"
          required
          min={loan.anchorDate}
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </label>
      <button type="submit" className="hz-button" disabled={save.isPending || day === ''}>
        Save
      </button>
      <ErrorNote error={save.error} />
    </form>
  )
}
