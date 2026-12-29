// The open form for one bill or subscription, new or existing, with the
// changes it can save, and the hook that says which one is open: one the
// address asks for ("?bill=<id>", how links from elsewhere open it) or one
// the owner opened on the page. Bills and Subscriptions both use them.

import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { Bill, Category } from '../../api/client'
import { useActionMutation } from '../../api/hooks'
import { BillForm, billFields, newBillName, type BillFields } from './BillForm'
import { FormCard } from './FormCard'
import { MarkPaid } from './MarkPaid'

/** Which bill is open in the form: a new one or an existing one. */
export type Editing = { bill?: Bill; initial: BillFields } | null

/**
 * What saving an existing bill sends: every field, but the amount only when
 * the owner changed it. The server takes a sent amount as one the owner set,
 * and a form opened before Leeway settled a new amount would send the old one
 * back with a rename.
 */
function billUpdate(fields: BillFields, opened: BillFields): Partial<BillFields> {
  if (fields.amountCents !== opened.amountCents) return fields
  const { amountCents: _unchanged, ...rest } = fields
  return rest
}

/** The open form, with the changes it can save. */
export function BillEditor({
  editing,
  categories,
  onClose,
}: {
  editing: NonNullable<Editing>
  categories: Category[]
  onClose: () => void
}) {
  const create = useActionMutation('create_bill')
  const update = useActionMutation('update_bill')
  const remove = useActionMutation('delete_bill')
  const { bill } = editing
  const close = { onSuccess: onClose }
  const save = (fields: BillFields) => {
    if (bill) update.mutate({ id: bill.id, ...billUpdate(fields, editing.initial) }, close)
    else create.mutate(fields, close)
  }
  return (
    <FormCard title={bill ? bill.name : newBillName(editing.initial.kind)}>
      {bill?.status === 'overdue' && <MarkPaid bill={bill} onDone={onClose} />}
      <BillForm
        bill={bill}
        initial={editing.initial}
        categories={categories}
        busy={create.isPending || update.isPending || remove.isPending}
        error={create.error ?? update.error ?? remove.error}
        onSubmit={save}
        onCancel={onClose}
        onDelete={bill ? () => remove.mutate({ id: bill.id }, close) : undefined}
        onCancelled={
          bill?.kind === 'subscription'
            ? () => remove.mutate({ id: bill.id, cancelled: true }, close)
            : undefined
        }
      />
    </FormCard>
  )
}

/**
 * Which bill is open: one the address asks for wins, so a link from elsewhere
 * opens it even over a form left open, then one opened on the page. Opening
 * or closing drops "?bill=", so a reload does not open the form again.
 */
export function useBillEditing(bills: Bill[] | undefined, today: string) {
  const [params, setParams] = useSearchParams()
  const [chosen, setChosen] = useState<Editing>(null)
  const asked = bills?.find((bill) => bill.id === params.get('bill'))
  const editing: Editing = asked ? { bill: asked, initial: billFields(asked, today) } : chosen
  const dropAsked = () => {
    if (params.has('bill')) setParams({}, { replace: true })
  }
  return {
    editing,
    open: (next: NonNullable<Editing>) => {
      setChosen(next)
      dropAsked()
    },
    close: () => {
      setChosen(null)
      dropAsked()
    },
  }
}
