// Adding a loan by hand from Debts, where people look for it: the same form as
// Things you own and owe, set to Loan with no other kind offered. A loan added
// here counts in net worth and in the payoff plans like one a bank sends.

import { useAction } from '../../../api/hooks'
import { FormCard } from '../FormCard'
import { OwnedForm } from './OwnedForm'

export function AddLoanForm({ onClose }: { onClose: () => void }) {
  // What is owned, only so a loan can be tied to a home or car without one.
  // The form opens at once and does without that choice if the list fails.
  const list = useAction('list_owned_and_owed')
  return (
    // Opens above the button that asked for it, so focus moves to its heading.
    <FormCard title="Add a loan" focusHeading>
      <OwnedForm owned={list.data?.owned ?? []} onlyKind="loan" onClose={onClose} />
    </FormCard>
  )
}
