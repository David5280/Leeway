// Tracking a charge as a bill, from its sheet: the bill form filled in from
// the charge, its next due date a month on. The owner checks what it usually
// costs and how often before it is added.

import { addCadence } from '../../../../server/src/lib/periods'
import type { Category, Transaction } from '../../api/client'
import { useActionMutation } from '../../api/hooks'
import { rulePattern } from '../../lib/transactions'
import { BillForm, billFields } from '../plan/BillForm'

export function TrackBill({
  tx,
  categories,
  onDone,
}: {
  tx: Transaction
  categories: Category[]
  onDone: () => void
}) {
  const create = useActionMutation('create_bill')
  const { displayName: name, amountCents, categoryId } = tx
  const nextDue = addCadence(tx.date, 'month', 1)
  const charged = { name, amountCents, categoryId, matchPattern: rulePattern(tx) }
  return (
    <BillForm
      initial={billFields(charged, nextDue)}
      categories={categories}
      busy={create.isPending}
      error={create.error}
      onSubmit={(fields) => create.mutate(fields, { onSuccess: onDone })}
      onCancel={onDone}
    />
  )
}
