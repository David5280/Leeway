// The form for adding or changing a bill or subscription.

import { useState, type FormEvent } from 'react'
import type { Bill, Category, Input } from '../../api/client'
import { CategorySelect } from '../../components/CategorySelect'
import { ErrorNote, Segmented, Setting, Switch } from '../../components/ui'
import { AmountNote, useAmountField } from '../../components/AmountNote'
import { parseMoney } from '../../lib/format'
import { typedAmount } from '../../lib/money'
import { AverageField, averageOf, averageReads } from './AverageField'
import { EndsField } from './EndsField'
import { MatchField } from './MatchField'
import { PaysOffField } from './PaysOffField'
import { BILL_CADENCES, type BillCadence } from './text'

export type BillFields = Required<Input<'create_bill'>>

const KINDS = [
  { value: 'bill', label: 'Bill' },
  { value: 'subscription', label: 'Subscription' },
] as const

/** What a new one is called, by the kind it starts as. */
export function newBillName(kind: BillFields['kind']): string {
  return kind === 'subscription' ? 'New subscription' : 'New bill'
}

/** A bill's editable fields, or a starting point for a new one. */
export function billFields(bill: Partial<BillFields> = {}, today: string): BillFields {
  return {
    name: bill.name ?? '',
    kind: bill.kind ?? 'bill',
    amountCents: bill.amountCents ?? 0,
    averageCents: bill.averageCents ?? null,
    cadence: bill.cadence ?? 'month',
    anchorDate: bill.anchorDate ?? today,
    matchPattern: bill.matchPattern ?? null,
    categoryId: bill.categoryId ?? null,
    autopay: bill.autopay ?? false,
    lastDueOn: bill.lastDueOn ?? null,
    financing: bill.financing ?? null,
  }
}

export function BillForm({
  bill,
  initial,
  categories,
  busy,
  error,
  onSubmit,
  onCancel,
  onDelete,
  onCancelled,
}: {
  bill?: Bill
  initial: BillFields
  categories: Category[]
  busy: boolean
  error: unknown
  onSubmit: (fields: BillFields) => void
  onCancel: () => void
  onDelete?: () => void
  /** The owner cancelled it: it comes off the list, and Leeway warns if it charges again. */
  onCancelled?: () => void
}) {
  const [fields, setFields] = useState(initial)
  const [amount, setAmount] = useState(typedAmount(initial.amountCents || null))
  const [average, setAverage] = useState(typedAmount(initial.averageCents))
  const set = (change: Partial<BillFields>) => setFields((f) => ({ ...f, ...change }))
  const amountCents = parseMoney(amount)
  // A bill is never negative, and Save waits for an amount above zero.
  const amountField = useAmountField(amount, { min: 0 })

  // What is paid already is not left to pay, unless its dates were just changed.
  const nextDueDate =
    bill && fields.anchorDate === bill.anchorDate ? bill.nextDueDate : fields.anchorDate

  function submit(event: FormEvent) {
    event.preventDefault()
    const pattern = fields.matchPattern?.trim()
    onSubmit({
      ...fields,
      amountCents: amountCents ?? 0,
      averageCents: averageOf(average),
      matchPattern: pattern || null,
    })
  }

  return (
    <form
      className="stack"
      onSubmit={submit}
      aria-label={bill ? `Edit ${bill.name}` : newBillName(initial.kind)}
    >
      <label className="field">
        Name
        <input
          className="input"
          required
          maxLength={80}
          value={fields.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <Setting label="Kind">
        <Segmented
          label="Kind"
          value={fields.kind}
          options={KINDS}
          onChange={(kind) => set({ kind })}
        />
      </Setting>
      <Setting label="Amount">
        <div className="row wrap">
          <input
            className="input num"
            style={{ width: 110 }}
            inputMode="decimal"
            required
            aria-label="Amount"
            {...amountField.inputProps}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <select
            className="input"
            style={{ width: 'auto' }}
            aria-label="How often"
            value={fields.cadence}
            onChange={(e) => set({ cadence: e.target.value as BillCadence })}
          >
            {Object.entries(BILL_CADENCES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <AmountNote id={amountField.id} text={amountField.shown} />
        </div>
      </Setting>
      <AverageField text={average} learnedCents={bill?.learnedAverageCents} onChange={setAverage} />
      <Setting label="Next due" hint="Later dates repeat from this one">
        <input
          className="input"
          type="date"
          required
          aria-label="Next due"
          style={{ width: 'auto' }}
          value={fields.anchorDate}
          onChange={(e) => set({ anchorDate: e.target.value })}
        />
      </Setting>
      <EndsField
        fields={fields}
        amountCents={amountCents}
        nextDueDate={nextDueDate}
        onChange={(lastDueOn) => set({ lastDueOn })}
      />
      <PaysOffField fields={fields} onChange={(financing) => set({ financing })} />
      <MatchField
        billName={fields.name}
        value={fields.matchPattern ?? ''}
        onChange={(matchPattern) => set({ matchPattern })}
      />
      <Setting label="Category" hint="Optional">
        <CategorySelect
          label="Category"
          emptyLabel="None"
          categories={categories.filter((c) => c.kind === 'expense')}
          value={fields.categoryId}
          onChange={(categoryId) => set({ categoryId })}
        />
      </Setting>
      <Setting
        label="Autopay"
        hint="Paid automatically, so it is only flagged when a payment stops showing"
      >
        <Switch label="Autopay" checked={fields.autopay} onChange={(autopay) => set({ autopay })} />
      </Setting>
      <ErrorNote error={error} />
      <div className="row wrap">
        <button
          type="submit"
          className="btn primary"
          disabled={busy || !amountCents || amountCents < 0 || !averageReads(average)}
        >
          {bill ? 'Save' : 'Add bill'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        {onDelete && (
          <button type="button" className="btn danger" onClick={onDelete} disabled={busy}>
            Delete
          </button>
        )}
        {onCancelled && (
          <button type="button" className="btn" onClick={onCancelled} disabled={busy}>
            I cancelled it
          </button>
        )}
      </div>
      {onCancelled && (
        <span className="small muted">
          Tell Leeway you cancelled it, and it warns you if you are charged again.
        </span>
      )}
    </form>
  )
}
