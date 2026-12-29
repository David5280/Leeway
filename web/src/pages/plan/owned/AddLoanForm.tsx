// Adding a loan by hand from Debts, where people look for it: the same form as
// Things you own and owe, set to Loan with no other kind offered. A loan added
// here counts in net worth and in the payoff plans like one a bank sends. One
// already paid as a bill starts with that bill's name and payment, which is how
// Leeway then knows the two are the same loan (server domain/billFinancing.ts).

import type { LoanLeftOut } from '../../../../../server/src/domain/billFinancing'
import { useAction } from '../../../api/hooks'
import { typedAmount } from '../../../lib/money'
import { FormCard } from '../FormCard'
import { OwnedForm } from './OwnedForm'

export function AddLoanForm({
  loan,
  onClose,
}: {
  /** The loan a bill pays, when it is that one. */
  loan?: LoanLeftOut
  onClose: () => void
}) {
  // What is owned, only so a loan can be tied to a home or car without one.
  // The form opens at once and does without that choice if the list fails.
  const list = useAction('list_owned_and_owed')
  return (
    // Opens above the button that asked for it, so focus moves to its heading.
    <FormCard title="Add a loan" focusHeading>
      <OwnedForm
        owned={list.data?.owned ?? []}
        onlyKind="loan"
        start={loan && { name: loan.name, payment: typedAmount(loan.monthlyCents) }}
        onClose={onClose}
      />
    </FormCard>
  )
}
