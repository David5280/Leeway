// Adding a loan by hand from Debts, where people look for it: the same form as
// Things you own and owe, opened on Loan. A loan added here counts in net
// worth and in the payoff plans like one a bank sends.

import { useAction } from '../../../api/hooks'
import { LoadingOrError } from '../../../components/ui'
import { FormCard } from '../FormCard'
import { OwnedForm } from './OwnedForm'

export function AddLoanForm({ onClose }: { onClose: () => void }) {
  // What is owned, so a loan is only offered to tie to a home or car without one.
  const list = useAction('list_owned_and_owed')
  return (
    <FormCard title="Add a loan">
      {list.data ? (
        <OwnedForm owned={list.data.owned} startKind="loan" onClose={onClose} />
      ) : (
        <LoadingOrError error={list.error} />
      )}
    </FormCard>
  )
}
