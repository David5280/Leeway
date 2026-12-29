// "Not counted yet": the loans Leeway knows only by their monthly bill, under
// the figures that leave them out (net worth, and when the debts are gone).
// Each is settled right here: what is left on a loan is added, and a bill that
// may be a loan or a lease is said to be one. With none, there is no card.

import { useState } from 'react'
import { FINANCINGS, type LoanLeftOut } from '../../../server/src/domain/billFinancing'
import { useActionMutation } from '../api/hooks'
import { AddLoanForm } from '../pages/plan/owned/AddLoanForm'
import { Card } from './design/Card'
import { Money } from './design/Money'
import { ErrorNote } from './ui'

const FINANCING_WORDS = { loan: 'Loan', lease: 'Lease', neither: 'Neither' } as const

export function LeftOutCard({ loans }: { loans: LoanLeftOut[] }) {
  const [adding, setAdding] = useState<LoanLeftOut | null>(null)
  if (adding) return <AddLoanForm loan={adding} onClose={() => setAdding(null)} />
  if (loans.length === 0) return null
  return (
    <Card static="list" label="Not counted yet" className="stack-sm">
      <h2>Not counted yet</h2>
      <p className="small muted">Leeway sees these payments, but not what is left to pay.</p>
      {loans.map((loan) => (
        <div key={loan.billId} className="row-between wrap">
          <span className="grow">
            {loan.name}{' '}
            <span className="small muted">
              <Money cents={loan.monthlyCents} /> a month
            </span>
          </span>
          {loan.isLoan ? (
            <button type="button" className="btn" onClick={() => setAdding(loan)}>
              Add what’s left
            </button>
          ) : (
            <LoanOrLease loan={loan} />
          )}
        </div>
      ))}
    </Card>
  )
}

/** Asks what a bill pays off when its name could mean either. A lease has nothing left to add. */
function LoanOrLease({ loan }: { loan: LoanLeftOut }) {
  const save = useActionMutation('update_bill')
  return (
    <div className="stack-xs" role="group" aria-label={`What ${loan.name} pays off`}>
      <span className="small muted">Is it a loan or a lease?</span>
      <div className="row wrap">
        {FINANCINGS.map((financing) => (
          <button
            key={financing}
            type="button"
            className="btn"
            disabled={save.isPending}
            onClick={() => save.mutate({ id: loan.billId, financing })}
          >
            {FINANCING_WORDS[financing]}
          </button>
        ))}
      </div>
      <ErrorNote error={save.error} />
    </div>
  )
}
